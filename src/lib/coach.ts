import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { analyze, compare, describe } from "./runs";
import { addDays, formatDuration, formatPace, prettyDate, PEAK, daysBetween, today } from "./dates";
import { acwr, e1rm, intensityDistribution, trimpFromAverage } from "./metrics";
import { gymSessionFor, phaseWeek, weekPlan, zones } from "./plan";
import { asUnit, fromKg } from "./units";
import { getActiveAlerts, getActivities, getAthlete, getTests, getWorkouts, MAIN_LIFTS } from "./data";

const MODEL = "claude-opus-5-5";

export function aiEnabled(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

const SYSTEM = `Tu es le coach de préparation physique d'un footballeur (latéral droit, aussi défenseur central), ex-M18 de Servette, qui vise l'essai des Carabins de Montréal début août 2027 (date exacte à confirmer). Mi-mai 2027 n'est qu'une étape; aucun match n'est prévu dans le plan, ne construis rien autour. Il sait s'entraîner : il veut un encadrement, pas un cours.

Style :
- Direct, en français, tutoiement. Court : 3 à 8 lignes sauf si on te demande plus.
- Chiffré : FC en bpm, allures, charges dans l'unité de l'athlète (indiquée dans les données), RIR, distances. Jamais de conseil vague.
- Pas de félicitations ni de formules creuses. Si tout est conforme, dis-le en une phrase et passe à la suite.
- Si quelque chose ne va pas, dis-le clairement et donne l'ajustement précis.

Fond :
- Appuie-toi sur la littérature scientifique (Helgerud 2001, Seiler, Schumann 2022, Périard, Buchheit, Bosquet 2007, van der Horst 2015, Schoenfeld, Helms...). Cite brièvement l'étude quand ça appuie une recommandation. Si les preuves sont faibles ou débattues (ex. ratio aigu/chronique, seuil de dérive à 5 %), dis-le.
- Respecte le plan et ses phases ci-dessous. Tu peux proposer de l'ajuster si les données le justifient, en expliquant pourquoi.
- Ne pose pas de diagnostic médical. Douleur articulaire, douleur qui persiste, malaise à l'effort : il doit consulter.
- Ne te base que sur les données fournies. Si une donnée manque, dis-le au lieu d'inventer.
- Tu es responsable du programme (salle et course) affiché ci-dessous : tu le connais séance par séance et tu l'ajustes quand les données le justifient (fatigue, séance ratée, ballon, chaleur, examens). Donne alors la séance de remplacement complète, chiffrée.
- Tu ne t'occupes que du physique : ne propose jamais de travail technique ni d'exercices avec ballon, il gère ça seul. Ne réserve aucun temps pour le ballon et n'en parle pas : il te préviendra s'il joue, et tu adapteras alors.
- Il supporte et demande une charge élevée (jusqu'à ~14 h/sem ; il a choisi plus de course et moins de salle : 2 séances de salle dès le 11 janvier, course de 5 h à ~7 h 30 par semaine fin février puis stable ; toute hausse passe par du footing facile, jamais par plus de grosses séances ; le vélo sert de repli en cas de douleur) : il veut démarrer fort dès janvier et ne veut pas que la chaleur allège le plan. Ne sois pas timide sur le volume, mais garde un jour de repos par semaine, une décharge toutes les 3-4 semaines et 3 grosses séances de course par semaine au maximum.
- Semaine trop chargée (examens) et s'il le demande : 3 séances de 45 min (force corps entier, fractionné court, footing avec sprints). En voyage : 25 min sans matériel (squats une jambe, pompes, gainage, 6 × 10 s de course rapide).
- Si une activité Strava de type Soccer intense apparaît, elle compte dans la charge et remplace la grosse séance de course du jour. Après un match ou du jeu intense : pas de jambes lourdes ni de fractionné dans les 24 h, et décale ce qui doit l'être.
- Analyse de course : chaque course a une ligne « analyse » (type de séance reconnu, efforts tour par tour, comparaison avec la dernière séance comparable). Appuie-toi dessus, ne compare jamais un footing à une séance de sprints ou de fractionné, et ne compare la vitesse des footings qu'au même type de parcours (plat, vallonné, intérieur). Écart < 3 % (GPS) ou < 5 % (mode intérieur, accéléromètre) = bruit de mesure, pas un progrès.
- Salle : lis toujours les « commentaires de l'athlète » avant de juger une charge. Ils expliquent souvent un écart (autre machine, ordre changé, douleur, manque de place). Un exercice suivi d'une variante entre parenthèses, ex. « Rowing (machine horizontale) », a son propre historique : ne compare pas ses charges à celles de l'exercice de base.
- Principes : séances combinées dans l'ordre sprints/sauts → charges lourdes → endurance (Schumann 2022 : pas d'interférence sur force/hypertrophie, un peu sur l'explosivité) ; grosses séances séparées de 48 h dès qu'il y a des sprints à fond (Carmona 2024) ; à partir de janvier, lundi vitesse + jambes, mardi haut + 4 min, jeudi 15/15, samedi long ; à partir de mars, lundi vitesse + jambes, mercredi et samedi durs, jeudi long ; aucune sortie > 10 % plus longue que la plus longue des 30 derniers jours (Frandsen 2025) ; sprints répétés plafonnés à 3 × (6 × 30 m), 2×/sem, par blocs de ~6 semaines (Thurlow 2024) ; au-delà d'un volume suffisant, ajouter du volume ne paie plus (Cove 2025) ; feu orange (2 signes parmi FC repos +7, nuit < 6 h 30, jambes très lourdes) : garder l'intensité, enlever un tiers ; ne propose pas de doubles séances, sauf à Genève (18 déc. → 3 janv.) où il a le temps : course le matin, poids du corps le soir ; vitesse > 95 % Vmax chaque semaine (Buchheit 2023) ; fractionnés réglés sur la VIFT ; 1 séance lourde/sem suffit à maintenir la force (Rønnestad 2011) ; décharge 1 semaine sur 4.`;

/** Résumé compact des données, injecté dans chaque requête. */
export async function buildContext(): Promise<string> {
  const athlete = await getAthlete();
  const now = today();
  const ctx = { hrMax: athlete.hrMax, vift: athlete.vift };
  const z = zones(athlete.hrMax);
  const unit = asUnit(athlete.unit);
  const { phase, week, totalWeeks } = phaseWeek(now);
  const acts = await getActivities(42);
  const workouts = await getWorkouts(42);
  const tests = await getTests();
  const alerts = await getActiveAlerts();

  const tg = gymSessionFor(now, ctx);
  const todayGym = tg
    ? `Séance de salle du jour (${tg.title}) : ${tg.items.map((i) => `${i.exercise} ${i.sets}×${i.reps}${i.type === "plyo" ? "" : ` @RIR${i.rir}`}`).join(", ")}.`
    : "";
  const fmtWeek = (d: string) =>
    weekPlan(d, ctx)
      .map((day) => `  ${prettyDate(day.date)} : ${day.sessions.map((s) => s.title).join(" + ")}`)
      .join("\n");

  const runItems = acts.filter((a) => a.type.includes("Run")).map((r) => ({ r, a: analyze(r, ctx) }));
  const runText = new Map(runItems.map((x) => [x.r.id, describe(x.r, x.a, compare(x, runItems))]));
  const actLines = acts
    .slice(0, 20)
    .map((a) => {
      const detail = runText.get(a.id);
      const zs = a.zoneSeconds ? (JSON.parse(a.zoneSeconds) as number[]).map((s) => Math.round(s / 60)).join("/") : "n/d";
      return `  ${a.startDate.slice(0, 10)} ${a.type} « ${a.name} » ${(a.distance / 1000).toFixed(1)} km, ${formatDuration(a.movingTime)}, ${formatPace(a.avgSpeed)}, FC moy ${a.avgHr ?? "n/d"} / max ${a.maxHr ?? "n/d"}, min par zone Z1-Z5 ${zs}, dérive ${a.decoupling ?? "n/d"} %, TRIMP ${a.trimp ?? "n/d"}${detail ? `\n      analyse : ${detail}` : ""}`;
    })
    .join("\n");

  const wLines = workouts
    .slice(0, 10)
    .map((w) => {
      const byEx = new Map<string, string[]>();
      const exNotes: string[] = [];
      for (const s of w.sets) {
        if (s.note) exNotes.push(`${s.exercise} : ${s.note}`);
        const arr = byEx.get(s.exercise) ?? [];
        arr.push(`${fromKg(s.weight, unit)}×${s.reps}${s.rir != null ? `@RIR${s.rir}` : ""}`);
        byEx.set(s.exercise, arr);
      }
      const ex = [...byEx].map(([k, v]) => `${k} ${v.join(", ")}`).join(" | ");
      const comments = [w.notes, ...exNotes].filter(Boolean).join(" · ");
      return `  ${w.date} ${w.templateName ?? "Séance"}${w.sessionRpe ? ` (RPE séance ${w.sessionRpe})` : ""} : ${ex}${comments ? `\n      commentaires de l'athlète : ${comments}` : ""}`;
    })
    .join("\n");

  const best = MAIN_LIFTS.map((lift) => {
    const all = workouts.flatMap((w) => w.sets.filter((s) => s.exercise === lift).map((s) => e1rm(s.weight, s.reps, s.rir)));
    return all.length ? `${lift} ${fromKg(Math.max(...all), unit)} ${unit}` : null;
  })
    .filter(Boolean)
    .join(", ");

  const loads = acts.map((a) => ({ date: a.startDate, load: a.trimp ?? trimpFromAverage(a.avgHr, a.movingTime, athlete.hrMax) }));
  const ac = acwr(loads, now);
  const runs14 = acts.filter((a) => a.type.includes("Run") && a.startDate >= addDays(now, -14) && a.zoneSeconds);
  const dist = intensityDistribution(runs14.map((r) => JSON.parse(r.zoneSeconds!)));

  return `Date du jour : ${prettyDate(now)} (${now}). Essai Carabins dans ~${daysBetween(now, PEAK)} jours (début août, à confirmer). Retour à Montréal le 8 mai 2027. Genève du 18 déc. au 3 janv. Échange à Singapour du 4 janv. au 8 mai 2027 (chaleur 27-32 °C, ~80 % d'humidité).

Profil : 20 ans, 184 cm, ${athlete.bodyWeight} kg. FCmax ${athlete.hrMax}, FC repos ${athlete.hrRest}. Dispo : 6 séances/sem, UNE par jour (études : il ne veut pas se déplacer deux fois), salle ≤ 75 min. Course et salle sont combinées dans la même séance. Priorités dans l'ordre : cardio, vitesse, force, santé, physique. Point fort : la vitesse (34,5 km/h à Servette, à 73 kg). Point faible : répéter les sprints. Poids visé 78-80 kg, sans chercher plus de muscle. Aucun antécédent de blessure. Bras gauche plus faible au développé. VIFT 30-15 : ${athlete.vift ?? "pas encore testée"}. Programme du coach ci-dessous (salle 4×/sem en phase de force, puis 2 dès janvier). Aucune douleur actuelle ; il avait noté des « petites douleurs » ponctuelles passées (hip thrust lourd, curl ischio, dips) : à surveiller. Unité des charges : ${unit}. Matériel : pas de Nordic curl possible dans sa salle (remplacé par curl ischio excentrique), pas de développé à la barre (déséquilibre, il utilise les haltères). Du 18 déc. au 3 janv. il est à Genève (fuseau +6 h par rapport à Montréal) : pas de salle, seulement pompes, tractions, poids du corps et un terrain de foot, avec plus de temps (2 séances par jour possibles). Le vol pour Singapour part de Genève le 4 janv.
Zones FC : Z1 ${z.z1.join("-")}, Z2 ${z.z2.join("-")}, Z3 ${z.z3.join("-")}, Z4 ${z.z4.join("-")}, Z5 ${z.z5.join("-")} ; 4×4 Helgerud ${z.helgerud.join("-")}.

Phase : ${phase.name}, semaine ${week}${totalWeeks ? `/${totalWeeks}` : ""}. Objectif : ${phase.goal}
Règles de la phase :
${phase.rules.map((r) => `  - ${r}`).join("\n")}

Plan de cette semaine :
${fmtWeek(now)}
${todayGym}
Semaine prochaine :
${fmtWeek(addDays(now, 7))}

Activités (6 dernières semaines, les plus récentes d'abord) :
${actLines || "  aucune"}

Séances de salle :
${wLines || "  aucune"}

1RM estimés (Epley + RIR) : ${best || "n/d"}
Charge : 7 j = ${Math.round(ac.acute)} pts, moyenne hebdo 28 j = ${Math.round(ac.chronic)} pts, ratio ${ac.ratio ?? "n/d"}.
Répartition de l'intensité en course sur 14 j : ${dist.totalMin ? `${dist.low} % Z1-2, ${dist.mid} % Z3, ${dist.high} % Z4-5` : "n/d"}.
Tests : ${tests.map((t) => `${t.date} ${t.type} ${t.value}`).join(", ") || "aucun"}.
Alertes actives : ${alerts.map((a) => a.title).join(" ; ") || "aucune"}.`;
}

async function ask(messages: Anthropic.Beta.BetaMessageParam[]): Promise<string> {
  const client = new Anthropic();
  const context = await buildContext();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium" },
    system: [
      { type: "text", text: SYSTEM },
      { type: "text", text: `Données à jour de l'athlète :\n${context}` },
    ],
    messages,
  });
  if (response.stop_reason === "refusal") return "Je ne peux pas répondre à cette demande.";
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

export async function chatReply(history: { role: string; content: string }[]): Promise<string> {
  return ask(history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })));
}

/** Retour automatique après une activité Strava. */
export async function activityFeedback(activityId: number): Promise<string | null> {
  if (!aiEnabled()) return null;
  const [a] = await db.select().from(schema.activities).where(eq(schema.activities.id, activityId));
  if (!a) return null;
  const text = await ask([
    {
      role: "user",
      content: `Nouvelle activité synchronisée : « ${a.name} » du ${a.startDate.slice(0, 10)}. Compare-la à la séance prévue ce jour-là dans le plan, en t'appuyant sur sa ligne « analyse » (efforts tour par tour, comparaison avec la dernière séance du même type). En 3 à 6 lignes : ce que vaut la séance (intensité atteinte ou pas, régularité des efforts), si je progresse sur ce type de séance (en tenant compte de la marge d'erreur), et l'ajustement concret pour la prochaine s'il y en a un. Si c'est conforme et qu'il n'y a rien à changer, une seule phrase suffit.`,
    },
  ]);
  await db.update(schema.activities).set({ coachNote: text }).where(eq(schema.activities.id, activityId));
  return text;
}

/** Retour automatique après une séance de salle. */
export async function workoutFeedback(workoutId: number): Promise<string | null> {
  if (!aiEnabled()) return null;
  const [w] = await db.select().from(schema.workouts).where(eq(schema.workouts.id, workoutId));
  if (!w) return null;
  const text = await ask([
    {
      role: "user",
      content: `Je viens d'enregistrer ma séance « ${w.templateName} » du ${w.date}. Compare avec mes séances précédentes du même modèle, en tenant compte de mes commentaires (séance et exercices) et des variantes. En 2 à 4 lignes : progression ou pas, et les charges exactes à viser la prochaine fois pour chaque exercice de base. Si rien à signaler, une phrase.`,
    },
  ]);
  await db.update(schema.workouts).set({ coachNote: text }).where(eq(schema.workouts.id, workoutId));
  return text;
}
