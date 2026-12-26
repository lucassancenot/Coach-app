/**
 * Moteur de planification. Tout est déterministe et chiffré.
 *
 * Références principales :
 * - Helgerud et al. 2001 (MSSE) : 4×4 min à 90-95 % FCmax, 2×/sem, 8 sem chez des footballeurs
 *   → VO2max +11 %, distance en match +20 %, sprints ×2.
 * - Schumann et al. 2022 (Sports Med) : l'entraînement concurrent n'altère ni la force max ni
 *   l'hypertrophie, mais freine la puissance, surtout si course et muscu sont dans la même séance.
 * - Périard et al. 2015/2021 : acclimatation à la chaleur, 60-90 min/j, l'essentiel en 7-14 j.
 * - Bickel 2011, Spiering 2021 : la force se maintient avec ~1/3 du volume si l'intensité reste.
 * - Buchheit 2008 : 30-15 IFT pour calibrer les intermittents.
 * - van der Horst 2015 : Nordic hamstring → environ moitié moins de blessures aux ischios.
 * - Bosquet 2007 (méta-analyse) : affûtage de 8-14 j, volume -41 à -60 %, intensité maintenue.
 * - Seiler 2010 : la majorité du volume en intensité basse (80/20).
 * - Frandsen 2025 (5205 coureurs) : une sortie > 10 % plus longue que la plus longue des 30 derniers jours → blessures ×1,6.
 * - Thurlow 2024 (méta-analyse) : 3 × (6 × 30 m), 2×/sem, 6 sem suffit ; en ajouter n'apporte rien de clair.
 * - Carmona 2024 : force des ischios et vitesse encore réduites 48-72 h après beaucoup de sprints → 48 h entre grosses séances.
 * - Rosenblat 2025, Cove 2025 : polarisé ou pyramidal, même VO2max ; au-delà d'un volume suffisant, en ajouter ne paie plus.
 * - Robineau et al. 2016 : ≥ 6 h (idéalement 24 h) entre force et endurance intense.
 * - Buchheit & Laursen 2013 ; Buchheit 2008-2021 : intermittents réglés sur la VIFT (85-105 %).
 * - Buchheit et al. 2023 : exposition > 95 % Vmax 2 jours avant le match → aucune blessure ischio en match.
 * - Racinais et al. 2015 (consensus) : acclimatation 60-90 min/j sur 1-2 semaines.
 * - Données de match : les latéraux ont les plus gros pics de course à haute vitesse et de sprints.
 */
import { addDays, daysBetween, mondayOf, weekday } from "./dates";
import { gymSession, type GymId } from "./programs";

export type SessionKind = "run" | "cross" | "gym" | "test" | "rest" | "recovery";

export interface Session {
  kind: SessionKind;
  key: string; // identifiant stable, sert à détecter si la séance a été faite
  title: string;
  lines: string[]; // prescription précise
  hr?: [number, number]; // fourchette FC cible
  durationMin?: number;
  template?: string; // nom de la séance de salle (sert à détecter si elle a été faite)
  gymId?: GymId; // séance de salle du programme du coach
  deload?: boolean; // version allégée de la séance de salle
  keySession?: boolean; // séance clé : alerte si elle saute
}

export interface Phase {
  id: "force" | "base" | "foot" | "dev" | "prepa" | "affutage" | "saison";
  name: string;
  start: string;
  end: string; // inclus
  goal: string;
  rules: string[];
}

/** Règle d'ajustement du jour, commune à toutes les phases. Seuils pratiques, pas des seuils prouvés. */
const READY =
  "Feu orange (2 signes parmi : FC de repos +7 bpm, nuit < 6 h 30, jambes très lourdes à l'échauffement) : garde l'intensité, enlève un tiers de la séance. Feu rouge (douleur > 3/10, ou qui change ta foulée) : pas de course, vélo facile.";
const HARD_EASY = "3 grosses séances de course par semaine, séparées d'au moins 48 h quand il y a des sprints à fond. Les autres jours sont vraiment faciles.";

export const PHASES: Phase[] = [
  {
    id: "force",
    name: "Bloc de force",
    start: "2026-11-16",
    end: "2027-01-03",
    goal: "Force maximale en salle jusqu'au 17 décembre, puis reprise de l'endurance à Genève : footings, test 30-15 le 29 décembre, première vitesse le 31.",
    rules: [
      "Genève : course le matin, poids du corps le soir. Pas de salle.",
      "La sortie longue repart de ta plus longue course récente (58 min) : 65, 70, puis 75 min.",
      "Le 29 décembre, le test règle toutes les distances des fractionnés de janvier.",
      READY,
    ],
  },
  {
    id: "base",
    name: "Gros moteur (Singapour)",
    start: "2027-01-04",
    end: "2027-02-28",
    goal: "Monter ton VO2max : 2 fractionnés par semaine (un long, un court) pendant 7 semaines, avec 290 à 350 min de course. Vitesse et force entretenues.",
    rules: [
      HARD_EASY,
      "Lundi vitesse + jambes, mardi 4 min, jeudi 15/15 + jambes. Mercredi et vendredi faciles, samedi long.",
      "Progression : durée des fractionnés d'abord, distance ensuite. Une seule chose augmente à la fois.",
      "Chaleur : cours à la FC, pas à l'allure. Fractionnés et vitesse avant 9 h ou après 19 h.",
      "Semaine du 8 février = décharge, avec le test 30-15 le 11.",
      READY,
    ],
  },
  {
    id: "foot",
    name: "Répétition des efforts",
    start: "2027-03-01",
    end: "2027-05-09",
    goal: "Ton point faible : répéter les sprints. 6 semaines à la dose de référence (jusqu'à 3 séries de 6 × 30 m, 2 fois par semaine), puis retour au VO2max pour ne rien perdre.",
    rules: [
      HARD_EASY,
      "Lundi vitesse maximale, mercredi sprints répétés, samedi sprints répétés + intermittent. Dès le 12 avril, le mercredi redevient un fractionné de 4 min.",
      "On ne dépasse pas 3 séries de sprints répétés : en faire plus n'apporte rien de clair (Thurlow 2024).",
      "Semaines du 22 mars et du 19 avril = décharge, test 30-15 le mercredi.",
      READY,
    ],
  },
  {
    id: "dev",
    name: "Développement (Montréal)",
    start: "2027-05-10",
    end: "2027-06-27",
    goal: "Deuxième bloc de VO2max, par temps plus frais : 4 à 6 × 4 min le mercredi, intermittent court le samedi. Une série de sprints répétés par semaine pour entretenir.",
    rules: [
      HARD_EASY,
      "Semaines du 31 mai et du 21 juin = décharge. Test 30-15 le 2 juin.",
      READY,
    ],
  },
  {
    id: "prepa",
    name: "Préparation intense",
    start: "2027-06-28",
    end: "2027-07-25",
    goal: "Le bloc le plus dur : deuxième cycle de sprints répétés, 2 fois par semaine, avec le plus gros volume d'intermittent le samedi.",
    rules: [
      HARD_EASY,
      "4 semaines de charge, puis affûtage : la fatigue accumulée est voulue, la forme sort ensuite.",
      READY,
    ],
  },
  {
    id: "affutage",
    name: "Affûtage avant l'essai",
    start: "2027-07-26",
    end: "2027-08-08",
    goal: "Arriver frais à l'essai des Carabins : volume réduit d'environ moitié, intensité conservée. Calé sur le 9 août tant que la date exacte n'est pas connue.",
    rules: ["On garde les séances intenses mais on les raccourcit (Bosquet 2007).", "Rien de nouveau, rien à rattraper."],
  },
  {
    id: "saison",
    name: "Essai et saison",
    start: "2027-08-09",
    end: "2099-12-31",
    goal: "Entretenir le moteur et la force.",
    rules: [
      "À reconstruire autour du calendrier de l'équipe après l'essai.",
    ],
  },
];

export function phaseFor(date: string): Phase {
  return PHASES.find((p) => date >= p.start && date <= p.end) ?? PHASES[0];
}

export interface Zones {
  z1: [number, number];
  z2: [number, number];
  z3: [number, number];
  z4: [number, number];
  z5: [number, number];
  helgerud: [number, number];
}

/** Zones en % FCmax (modèle 5 zones). */
export function zones(hrMax: number): Zones {
  const p = (x: number) => Math.round(hrMax * x);
  return {
    z1: [p(0.5), p(0.7) - 1],
    z2: [p(0.7), p(0.8) - 1],
    z3: [p(0.8), p(0.87) - 1],
    z4: [p(0.87), p(0.93) - 1],
    z5: [p(0.93), hrMax],
    helgerud: [p(0.9), p(0.95)],
  };
}

export interface PlanContext {
  hrMax: number;
  vift: number | null; // km/h
}

/** Vitesse (km/h) et distance (m) à parcourir en `sec` secondes à un % de la VIFT. */
const metres = (vift: number, pct: number, sec: number) => Math.round(((vift * pct) / 3.6) * sec);

const REST: Session = { kind: "rest", key: "rest", title: "Repos", lines: ["Repos complet. Sommeil ≥ 8 h, 1,6-2,2 g de protéines/kg/j."] };

/** Séance de salle du programme (le détail des exercices et des charges est dans l'onglet Salle). */
function gymS(id: GymId, phase: Phase["id"], week: number, deload: boolean, extra: string[] = []): Session {
  const g = gymSession(id, phase, week, deload);
  const mains = g.items.filter((i) => i.main).map((i) => `${i.exercise} ${i.sets}×${i.reps} @RIR${i.rir}`);
  return {
    kind: "gym",
    key: `gym-${id}`,
    title: g.title,
    template: g.title,
    gymId: id,
    deload,
    keySession: true,
    lines: [
      ...extra,
      `Objectif : ${g.focus}`,
      ...(mains.length ? [`Séance : ${mains.join(" · ")}, puis les accessoires (${g.items.length} exercices en tout, charges dans l'onglet Salle).`] : [`Séance : ${g.items.length} exercices, détail dans l'onglet Salle.`]),
      "Récup : 2-3 min sur les gros exercices, 60-90 s sur les petits.",
      ...(mains.length ? ["Réussi si : toutes les reps au RIR prévu, montée la plus rapide possible, jamais l'échec."] : []),
    ],
  };
}

function z2(min: number, ctx: PlanContext, extra: string[] = [], title?: string): Session {
  const z = zones(ctx.hrMax);
  return {
    kind: "run",
    key: "run-z2",
    title: title ?? `Footing Z2 · ${min} min`,
    durationMin: min,
    hr: z.z2,
    lines: [
      "Objectif : ajouter du volume sans fatigue, pour être à fond les jours durs.",
      `Séance : ${min} min entre ${z.z2[0]} et ${z.z2[1]} bpm. Les 10 premières minutes peuvent rester en dessous.`,
      `Réussi si : tu parles en phrases complètes et tu finis avec de l'énergie. Au-dessus de ${z.z2[1]} bpm, ralentis ou marche.`,
      ...extra,
    ],
  };
}

function longRun(min: number, ctx: PlanContext): Session {
  const z = zones(ctx.hrMax);
  return {
    kind: "run",
    key: "run-long",
    title: `Sortie longue · ${min} min`,
    durationMin: min,
    hr: z.z2,
    keySession: true,
    lines: [
      "Objectif : endurance de fond (capillaires, mitochondries, résistance des tendons).",
      `Séance : ${min} min, première moitié vers ${z.z2[0]}-${z.z2[0] + 9} bpm, seconde moitié sans dépasser ${z.z2[1]}.`,
      "Réussi si : même vitesse au début et à la fin, avec une FC qui monte de moins de 5 %.",
      "Limite : pas plus de 10 % au-dessus de ta plus longue sortie des 30 derniers jours, même si tu te sens bien (Frandsen 2025).",
      ...(min >= 80 ? ["Énergie : 30 g de glucides et ~500 ml d'eau par heure."] : []),
    ],
  };
}

function helgerud(reps: number, ctx: PlanContext, minutes = 4): Session {
  const z = zones(ctx.hrMax);
  const target = ctx.vift
    ? `vise ${metres(ctx.vift, 0.8, minutes * 60)} m par effort (80 % de ta VIFT)`
    : minutes === 4
      ? "repère : tes 715-735 m du 15 décembre (mesure à ± 5 %)"
      : "un peu plus vite que sur les 4 min";
  return {
    kind: "run",
    key: "run-hiit",
    title: `Fractionné ${reps}×${minutes} min`,
    durationMin: 17 + reps * minutes + (reps - 1) * 3,
    hr: z.helgerud,
    keySession: true,
    lines: [
      "Objectif : VO2max, le cœur pompe plus de sang à chaque battement (Helgerud 2007).",
      "Échauffement : 12 min faciles + 3 accélérations de 15 s.",
      `Séance : ${reps} × ${minutes} min ; ${target}. La FC doit atteindre ${z.helgerud[0]}-${z.helgerud[1]} bpm dans la 2e moitié de chaque effort. La FC a le dernier mot sur la distance.`,
      `Récup : 3 min de trot léger, vers ${Math.round(ctx.hrMax * 0.7)} bpm. Puis 5 min faciles à la fin.`,
      "Réussi si : moins de 5 % de distance perdue entre le premier et le dernier effort.",
      "La prochaine fois : si c'est réussi, +10 à 15 m par effort. Sinon, garde la même distance.",
      "Fatigué : enlève un effort, ne baisse pas l'intensité.",
    ],
  };
}

function test3015(): Session {
  return {
    kind: "test",
    key: "test-3015",
    title: "Test 30-15 IFT",
    durationMin: 35,
    keySession: true,
    lines: [
      "Objectif : trouver ta VIFT, la vitesse qui règle les distances de tous tes fractionnés.",
      "Échauffement : 15 min, avec 3 accélérations.",
      "Séance : 3 lignes (A, milieu, B) sur 40 m, zones de 3 m. 30 s de course + 15 s de récup en suivant la bande-son, départ 8 km/h, +0,5 km/h par palier.",
      "Fin du test : quand tu rates 3 fois la zone au bip. Ta VIFT est la vitesse du dernier palier complété ; entre-la dans l'onglet Course.",
      "À savoir : il faut au moins +0,5 km/h pour parler de progrès, en dessous c'est du bruit. Même terrain et mêmes chaussures à chaque fois.",
    ],
  };
}

type Pattern = "15/15" | "10/20" | "30/30";
const PATTERN_PCT: Record<Pattern, number> = { "15/15": 0.95, "10/20": 1.0, "30/30": 0.9 };

function intervalLine(series: number, minutes: number, ctx: PlanContext, pattern: Pattern): string {
  const work = Number(pattern.split("/")[0]);
  const pct = PATTERN_PCT[pattern];
  const goal = ctx.vift
    ? `${metres(ctx.vift, pct, work)} m à chaque course (${Math.round(pct * 100)} % de ta VIFT), en ligne droite`
    : "allure très dure mais identique du début à la fin (distance exacte après le test 30-15)";
  return `${series} × ${minutes} min de ${pattern} (s de course / s de récup debout), ${goal}`;
}

const RSA_SHUTTLE = "6 × 30 m en navette (15 + 15 m), départ toutes les 25 s";

function intermittent(series: number, minutes: number, ctx: PlanContext, pattern: Pattern = "15/15", rsa = 0): Session {
  return {
    kind: "run",
    key: "run-1515",
    title: `Intermittent ${pattern} · ${series}×${minutes} min${rsa ? " + sprints répétés" : ""}`,
    durationMin: 15 + series * minutes + (series - 1) * 3 + rsa * 6,
    keySession: true,
    lines: [
      "Objectif : VO2max avec des appuis rapides, plus proche du football que les 4 min.",
      "Échauffement : 12 min faciles, gammes, 3 accélérations.",
      `Séance : ${intervalLine(series, minutes, ctx, pattern)}. 3 min de marche entre les séries.`,
      ...(rsa ? [`Pour finir : ${rsa} série${rsa > 1 ? "s" : ""} de ${RSA_SHUTTLE}, à fond.`] : []),
      "Réussi si : tu tiens la même distance jusqu'à la dernière course, effort ressenti de 8/10.",
      "La prochaine fois : si c'est réussi, +1 m par course. Sinon, même distance.",
      "Fatigué : enlève une série, garde la vitesse.",
    ],
  };
}

/** Ancienne séance de vitesse, gardée pour les semaines déjà passées du bloc de force. */
function maxSpeed(reps: number, extra: string[] = []): Session {
  return {
    kind: "run",
    key: "run-sprint",
    title: "Vitesse max",
    keySession: true,
    lines: [`3 × 20 m départ arrêté, puis ${reps} × 20 m lancés à vitesse max, récup 3 min.`, ...extra],
  };
}

/** Meilleure vitesse connue (Servette, M18) : repère des sprints lancés. */
const TOP_SPEED = 34.5;

/** Sprints lancés, élan et intensité qui montent par paliers : 0 = reprise, 3 = profil latéral complet. */
function sprint(stage: 0 | 1 | 2 | 3, reps: number, cod = false, extra: string[] = []): Session {
  const [run, fly, pct] = ([[20, 20, 92], [25, 20, 95], [30, 20, 100], [30, 30, 100]] as const)[stage];
  const t = (v: number) => (fly / ((TOP_SPEED * v) / 360)).toFixed(2).replace(".", ",");
  return {
    kind: "run",
    key: "run-sprint",
    title: cod ? "Vitesse + changements de direction" : "Vitesse",
    durationMin: 45,
    keySession: true,
    lines: [
      ...extra,
      "Objectif : retrouver ta vitesse de pointe et habituer tes ischios au sprint (Malone 2017).",
      "Échauffement : 6 min de footing, 5 min de gammes, puis 3 accélérations de 40 m à 70, 80 et 90 %.",
      `Séance : 3 × 10 m et 2 × 20 m départ arrêté (récup 90 s), puis ${reps} × ${fly} m lancés après ${run} m d'élan, ${pct === 100 ? "à vitesse MAXIMALE" : `à ~${pct} %, rapide et relâché`} (récup 3 min).`,
      ...(cod ? ["Pour finir : 6 × navette 5-10-5, récup 90 s, en alternant le premier côté."] : []),
      `Repère : ${fly} m lancés en ${t(pct)} s = ${pct === 100 ? "34,5 km/h, ta meilleure vitesse" : `${pct} % de tes 34,5 km/h`} (vidéo au ralenti).`,
      `Arrête-toi si : tu perds plus de 3 % sur ton meilleur chrono du jour (${(fly / ((TOP_SPEED * pct) / 360) * 0.03).toFixed(2).replace(".", ",")} s), ou si un ischio tire.`,
    ],
  };
}

const EASY_END = (min: number) => `Retour au calme : ${min} min de footing très facile.`;

/** Dose de référence des sprints répétés : 3 × (6 × 30 m), 2×/sem, 6 sem (méta-analyse Thurlow 2024). En faire plus n'apporte rien de clair. */
function rsa(sets: number, ctx: PlanContext, easy = 25): Session {
  const z = zones(ctx.hrMax);
  return {
    kind: "run",
    key: "run-rsa",
    title: `Sprints répétés ${sets}×6`,
    durationMin: 15 + sets * 6 + easy,
    keySession: true,
    lines: [
      "Objectif : enchaîner les sprints sans ralentir, ton point faible n° 1.",
      "Échauffement : 15 min avec gammes et 3 accélérations.",
      `Séance : ${sets} × (6 × 30 m à fond en ligne droite, 20 s de récup debout). 4 min de marche entre les séries.`,
      `Pour finir : ${easy} min faciles (${z.z2[0]}-${z.z2[1]} bpm) sur jambes fatiguées.`,
      "Réussi si : ton dernier sprint a moins de 5-6 % de retard sur le premier (~0,25 s sur 30 m).",
      "Arrête-toi si : tu dépasses 10 % de retard. Au-delà, tu t'entraînes à courir lentement.",
    ],
  };
}

/** Samedi à partir de mars : sprints répétés d'abord (frais), puis VO2max en intermittent. */
function rsaIntermittent(sets: number, series: number, minutes: number, ctx: PlanContext, pattern: Pattern = "15/15"): Session {
  return {
    kind: "run",
    key: "run-rsa",
    title: `Sprints répétés ${sets}×6 + ${pattern} ${series}×${minutes} min`,
    durationMin: 15 + sets * 6 + series * minutes + (series - 1) * 3 + 10,
    keySession: true,
    lines: [
      "Objectif : sprinter, puis tenir un effort de VO2max, comme dans une fin de match de latéral.",
      "Échauffement : 15 min avec gammes et 3 accélérations.",
      `Séance : 1) ${sets} × (${RSA_SHUTTLE}), 4 min entre les séries. 2) 5 min de trot. 3) ${intervalLine(series, minutes, ctx, pattern)}, 3 min entre les séries.`,
      EASY_END(10),
      "Réussi si : les distances de l'intermittent tiennent malgré les sprints.",
      "Fatigué : garde les sprints, enlève une série d'intermittent.",
    ],
  };
}

function plyoShort(contacts: number): Session {
  return {
    kind: "run",
    key: "run-sprint",
    title: "Rappel vitesse + pliométrie",
    durationMin: 30,
    lines: [
      "Objectif : réveiller le système nerveux sans fatiguer.",
      "Échauffement : 12 min + gammes.",
      `Séance : 3 × 20 m lancés à vitesse max (récup 3 min), puis ~${contacts} contacts de sauts groupés, bonds et hops.`,
    ],
  };
}

function prevention(): string {
  return "Prévention : 15 min après la course. Pont ischio une jambe, talon sur un banc 2×8/côté, Copenhague 2×6/côté, mollets 2×15.";
}

const STRIDES = "Pour finir : 4 lignes droites de 80 m, rapides mais relâchées.";

// ─── Phases ───────────────────────────────────────────────────────
// 6 séances par semaine, un seul déplacement par jour : la course est collée à la salle.
// Ordre dans une séance combinée : neuromusculaire d'abord (sprints, sauts), puis charges lourdes,
// puis endurance. Course + muscu dans la même séance n'altère ni la force ni l'hypertrophie
// (Schumann 2022) ; seule l'explosivité en pâtit un peu, d'où les sprints en début de séance.
// À volume égal, la fréquence change peu les gains (Schoenfeld 2019).

const FIRST = "En début de séance, avant la salle (même déplacement).";
const AFTER = "Juste après la salle, dans la même séance (tapis, vélo ou dehors).";

function phaseForce(week: number, day: number, ctx: PlanContext): Session[] {
  const deload = week >= 6; // semaine du 28 déc.
  const z2min = [30, 30, 35, 40, 40, 40, 30][Math.min(week, 6)];
  const long = [45, 45, 50, 55, 60, 60, 40][Math.min(week, 6)];
  const hiit: Session = deload
    ? helgerud(3, ctx)
    : week === 3
      ? helgerud(5, ctx, 3)
      : week === 5
        ? intermittent(2, 8, ctx, "15/15")
        : helgerud(4, ctx);
  const withNote = (s: Session, note: string): Session => ({ ...s, lines: [note, ...s.lines] });
  switch (day) {
    case 0:
      return [maxSpeed(deload ? 2 : 4, [FIRST, "Pas d'espace pour sprinter à la salle : fais-les juste avant d'entrer, ou 6 × 8 s en côte."]), gymS("basA", "force", week, deload)];
    case 1:
      return [gymS("hautA", "force", week, deload), withNote(hiit, AFTER)];
    case 2:
      // Semaine du 14 déc. : le vol de vendredi sert de jour de repos.
      if (week === 4) return [z2(50, ctx, ["Vraiment facile, en bas de la zone : jambes lourdes demain."])];
      return [{ ...REST, lines: ["Repos (études). 48 h entre le fractionné et la séance de jambes de jeudi."] }];
    case 3:
      return week === 4 ? [gymS("basB", "force", week, deload), z2(30, ctx, [AFTER])] : [gymS("basB", "force", week, deload)];
    case 4:
      return [gymS("hautB", "force", week, deload), z2(z2min, ctx, [AFTER, "4 accélérations progressives de 20 s à la fin."])];
    case 5:
      return [longRun(long, ctx)];
    default:
      return [REST];
  }
}

// ─── Genève (18 déc. → 3 janv.) ───────────────────────────────────
// Pas de salle, mais du temps et un terrain : on avance la base aérobie prévue à Singapour,
// on garde vitesse et pliométrie au terrain et la force au poids du corps (2 bas + 2 haut / sem).
// Deux séances par jour possibles : course le matin, poids du corps le soir à la maison.
export const GENEVA_START = "2026-12-18";
export const GENEVA_END = "2027-01-03";

/** Séances non faites (fin d'examens puis voyage) : retirées du plan, rien à rattraper. */
const SKIPPED: Session = { kind: "rest", key: "rest", title: "Non fait", lines: ["Séance non faite (fin d'examens, voyage). Rien à rattraper."] };

function phaseGeneva(date: string, ctx: PlanContext): Session[] {
  const EVENING = "Le soir, à la maison (ou au terrain juste après la course).";
  const COLD = "Par temps froid (< 5 °C) : 5 min d'échauffement en plus, pas de sprint sur terrain gelé (fais-les en côte sur du bitume sec).";
  const HEAT =
    "Optionnel, avant Singapour : bain à 40 °C pendant 30-40 min ou sauna 20-30 min juste après la séance. 5-6 jours suffisent à amorcer l'acclimatation (Zurawlew 2016). Bois avant et pendant, sors si tu as des vertiges.";
  const pdc = (id: "pdcBas" | "pdcHaut", light = false) => gymS(id, "force", 0, light, [EVENING]);
  const withLines = (s: Session, ...lines: string[]): Session => ({ ...s, lines: [...s.lines, ...lines] });
  const plan: Record<string, Session[]> = {
    "2026-12-18": [{ kind: "rest", key: "rest", title: "Vol Montréal → Genève", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Genève (+6 h) dès l'embarquement."] }],
    "2026-12-19": [SKIPPED],
    "2026-12-20": [SKIPPED],
    // Reprise après 5 jours sans entraînement (fin d'examens, voyage, décalage) : une semaine d'endurance fondamentale.
    "2026-12-21": [z2(45, ctx, ["Fait : 48 min à 115 bpm."], "Reprise · footing facile")],
    "2026-12-22": [z2(50, ctx), pdc("pdcBas", true)],
    "2026-12-23": [z2(50, ctx)],
    "2026-12-24": [z2(60, ctx), pdc("pdcHaut", true)],
    "2026-12-25": [{ ...REST, lines: ["Noël : repos complet."] }],
    // Plus longue sortie récente : 58 min / 7,8 km (22 déc.), donc 65 min et pas 75.
    "2026-12-26": [longRun(65, ctx)],
    "2026-12-27": [z2(45, ctx, [prevention()]), pdc("pdcBas", true)],
    "2026-12-28": [z2(35, ctx, [STRIDES, "Demain : le test. Reste vraiment facile, mange des glucides ce soir."])],
    "2026-12-29": [withLines(test3015(), EASY_END(15), "Terrain gelé ou glissant : inverse avec la journée de demain.")],
    "2026-12-30": [z2(50, ctx, [HEAT]), pdc("pdcHaut")],
    // Premier sprint depuis le 14 déc. : 92 %, pas 100 %, et 48 h après le test.
    "2026-12-31": [
      withLines(sprint(0, 4, false, ["Première séance de vitesse depuis le 14 décembre : on ne va pas à fond."]), "Pliométrie : ~30 contacts sur l'herbe (sauts groupés, bonds par 3, hops latéraux), contacts courts.", COLD, EASY_END(15)),
      pdc("pdcBas", true),
    ],
    "2027-01-01": [{ ...REST, lines: ["Repos complet."] }],
    "2027-01-02": [withLines(intermittent(3, 7, ctx, "15/15"), EASY_END(15)), pdc("pdcHaut")],
    "2027-01-03": [withLines(longRun(70, ctx), HEAT)],
  };
  return plan[date] ?? [REST];
}

function phaseBase(week: number, day: number, ctx: PlanContext): Session[] {
  // Semaine 1 : vol lundi, reprise complète dès jeudi (choix de l'athlète : démarrer fort).
  if (week === 0) {
    const hiit = helgerud(4, ctx);
    return [
      [{ ...REST, title: "Vol Genève → Singapour", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Singapour dès l'embarquement."] }],
      [z2(35, ctx, ["Décalage : cours dehors, à la lumière du jour (7 h d'écart). Pas de sieste > 20 min."])],
      [z2(60, ctx, [prevention()])],
      [sprint(1, 4, false, [FIRST]), gymS("basA", "base", week, false)],
      [gymS("hautA", "base", week, false), { ...hiit, lines: [AFTER, ...hiit.lines, "Sécurité : vertiges, frissons ou nausées, arrête-toi et rafraîchis-toi."] }],
      [longRun(75, ctx)],
      [REST],
    ][day];
  }
  const deload = week === 5; // semaine du 8 févr.
  const at = <T,>(v: T[]): T => v[week - 1]; // semaines 1 à 7
  switch (day) {
    case 0:
      return [sprint(at([1, 1, 2, 2, 1, 2, 2] as const), at([4, 5, 4, 5, 3, 5, 5]), true, [FIRST]), gymS("basA", "base", week, deload)];
    case 1: {
      const hiit = at([helgerud(4, ctx), helgerud(5, ctx), helgerud(5, ctx), helgerud(6, ctx), helgerud(3, ctx), helgerud(5, ctx), helgerud(6, ctx)]);
      return [gymS("hautA", "base", week, deload), { ...hiit, lines: [AFTER, ...hiit.lines] }];
    }
    case 2:
      return [z2(at([60, 65, 70, 75, 40, 75, 75]), ctx, [prevention()])];
    case 3: {
      if (deload) return [test3015(), gymS("basB", "base", week, true, ["Après le test : version allégée, saute la pliométrie."])];
      const it = intermittent(at([2, 3, 3, 3, 0, 3, 3]), at([8, 7, 8, 8, 0, 8, 8]), ctx, week === 7 ? "10/20" : "15/15", at([0, 0, 1, 1, 0, 1, 2]));
      return [
        { ...it, lines: ["Ordre du jour : bonds et hops de la séance Bas B dans l'échauffement, puis l'intermittent, puis la salle.", ...it.lines] },
        gymS("basB", "base", week, false, ["Après l'intermittent : on regroupe les efforts durs le même jour pour que demain soit vraiment facile."]),
      ];
    }
    case 4:
      return [z2(at([40, 45, 50, 50, 30, 50, 50]), ctx, [STRIDES])];
    case 5:
      return [longRun(at([80, 85, 90, 90, 60, 90, 90]), ctx)];
    default:
      return [REST];
  }
}

interface IntenseWeek {
  stage: 2 | 3;
  sprints: number;
  wed: Session; // grosse séance du mercredi (48 h après la vitesse)
  sat: Session; // grosse séance du samedi (48-72 h après, 48 h avant la vitesse)
  deload?: boolean;
}

/** Semaine type à partir de mars : 3 grosses séances (lun, mer, sam) toujours séparées de 48 h, 2 salles, le reste facile. */
function intenseWeek(phase: "foot" | "dev" | "prepa", week: number, day: number, ctx: PlanContext, w: IntenseWeek): Session[] {
  const d = !!w.deload;
  switch (day) {
    case 0:
      return [sprint(w.stage, w.sprints, true, [FIRST]), gymS("basA", phase, week, d)];
    case 1:
      return [gymS("hautA", phase, week, d), z2(d ? 35 : 60, ctx, [AFTER])];
    case 2:
      return [w.wed];
    case 3:
      return [d ? z2(50, ctx) : longRun(90, ctx)];
    case 4:
      return [z2(d ? 30 : 45, ctx, [prevention()])];
    case 5:
      return [w.sat];
    default:
      return [REST];
  }
}

function phaseFoot(week: number, day: number, ctx: PlanContext, date: string): Session[] {
  // Vol Singapour → Montréal : seule interruption, le reste de la semaine est normal.
  if (date === "2027-05-08") return [{ ...REST, title: "Vol Singapour → Montréal", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Montréal dès l'embarquement."] }];
  if (date === "2027-05-09") return [z2(30, ctx, ["Décalage : le matin, à la lumière du jour (12 h d'écart)."])];
  const mix = (sets: number, series: number, min: number, p: Pattern = "15/15") => rsaIntermittent(sets, series, min, ctx, p);
  // Semaines 1-6 : bloc de sprints répétés à la dose de référence. Semaines 7-10 : retour au VO2max, sprints répétés entretenus.
  const plan: IntenseWeek[] = [
    { stage: 2, sprints: 4, wed: rsa(2, ctx), sat: mix(2, 2, 7) },
    { stage: 2, sprints: 5, wed: rsa(3, ctx), sat: mix(2, 2, 8) },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 2, 8) },
    { stage: 2, sprints: 3, wed: test3015(), sat: mix(1, 1, 8), deload: true },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 2, 8, "10/20") },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 2, 9) },
    { stage: 3, sprints: 4, wed: helgerud(5, ctx), sat: rsa(3, ctx, 35) },
    { stage: 3, sprints: 3, wed: test3015(), sat: mix(1, 1, 8), deload: true },
    { stage: 3, sprints: 4, wed: helgerud(6, ctx), sat: rsa(3, ctx, 35) },
    { stage: 3, sprints: 4, wed: helgerud(6, ctx), sat: rsa(3, ctx, 35) },
  ];
  return intenseWeek("foot", week, day, ctx, plan[week]);
}

function phaseDev(week: number, day: number, ctx: PlanContext): Session[] {
  const mix = (sets: number, series: number, min: number, p: Pattern = "15/15") => rsaIntermittent(sets, series, min, ctx, p);
  // Bloc VO2max : une séance longue + une séance courte par semaine, sprints répétés entretenus à petite dose.
  const plan: IntenseWeek[] = [
    { stage: 2, sprints: 4, wed: helgerud(4, ctx), sat: mix(1, 2, 8) },
    { stage: 3, sprints: 4, wed: helgerud(5, ctx), sat: mix(1, 3, 7) },
    { stage: 3, sprints: 4, wed: helgerud(6, ctx), sat: mix(1, 3, 8) },
    { stage: 3, sprints: 3, wed: test3015(), sat: mix(1, 1, 8), deload: true },
    { stage: 3, sprints: 4, wed: helgerud(5, ctx), sat: mix(1, 3, 8, "30/30") },
    { stage: 3, sprints: 4, wed: helgerud(6, ctx), sat: mix(1, 3, 8, "30/30") },
    { stage: 3, sprints: 3, wed: helgerud(3, ctx), sat: mix(1, 1, 8), deload: true },
  ];
  return intenseWeek("dev", week, day, ctx, plan[week]);
}

function phasePrepa(week: number, day: number, ctx: PlanContext): Session[] {
  const mix = (sets: number, series: number, min: number, p: Pattern = "15/15") => rsaIntermittent(sets, series, min, ctx, p);
  // Deuxième bloc de sprints répétés : 4 semaines + les 2 semaines d'affûtage.
  const plan: IntenseWeek[] = [
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(2, 3, 7) },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 3, 7) },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 3, 8, "10/20") },
    { stage: 3, sprints: 4, wed: rsa(3, ctx), sat: mix(3, 3, 8) },
  ];
  return intenseWeek("prepa", week, day, ctx, plan[week]);
}

function phaseAffutage(week: number, day: number, ctx: PlanContext): Session[] {
  // Bosquet 2007, Vachon 2021 : volume -41 à -60 %, intensité maintenue, 8-14 jours.
  if (week === 0) {
    return [
      [sprint(3, 4, false, [FIRST]), gymS("basA", "affutage", week, false)],
      [gymS("hautA", "affutage", week, false), z2(35, ctx, [AFTER])],
      [z2(30, ctx, [STRIDES])],
      [test3015()],
      [z2(25, ctx)],
      [rsaIntermittent(2, 1, 8, ctx)],
      [REST],
    ][day];
  }
  return [
    [sprint(3, 3, false, [FIRST]), gymS("basA", "affutage", week, true)],
    [z2(30, ctx)],
    [intermittent(2, 5, ctx, "15/15", 1)],
    [z2(25, ctx, [STRIDES])],
    [REST],
    [plyoShort(20)],
    [z2(20, ctx, ["Veille de l'essai : très facile, 4 lignes droites. Sommeil et glucides."])],
  ][day];
}

function phaseSaison(day: number, ctx: PlanContext): Session[] {
  return [
    [sprint(2, 4, false, [FIRST]), gymS("basA", "saison", 0, false)],
    [gymS("hautA", "saison", 0, false), z2(30, ctx, [AFTER, prevention()])],
    [intermittent(2, 8, ctx, "15/15", 1)],
    [z2(40, ctx)],
    [{ ...REST, lines: ["Repos complet."] }],
    [rsa(2, ctx)],
    [REST],
  ][day];
}

/**
 * Endurance sans impact, regroupée en 2 vraies séances par semaine les jours faciles. Au-delà du volume nécessaire,
 * en ajouter ne fait pas progresser davantage (Cove 2025) : on ne la colle plus aux grosses séances.
 */
function crossMinutes(date: string): number {
  if (date <= GENEVA_END) return 0;
  const phase = phaseFor(date);
  const week = Math.floor(daysBetween(mondayOf(phase.start), mondayOf(date)) / 7);
  const day = weekday(date);
  if (phase.id === "base") {
    if (week === 0) return 0;
    return (week === 5 ? [0, 0, 30, 0, 0, 0, 0] : [0, 0, 45, 0, 45, 0, 0])[day];
  }
  if (phase.id === "foot" || phase.id === "dev" || phase.id === "prepa") {
    const deload = (phase.id === "foot" && (week === 3 || week === 7)) || (phase.id === "dev" && (week === 3 || week === 6));
    return (deload ? [0, 30, 0, 0, 0, 0, 0] : [0, 45, 0, 0, 45, 0, 0])[day];
  }
  return 0;
}

function cross(min: number, ctx: PlanContext): Session {
  const p = (x: number) => Math.round(ctx.hrMax * x);
  return {
    kind: "cross",
    key: "cross",
    title: `Endurance sans impact · ${min} min`,
    durationMin: min,
    hr: [p(0.62), p(0.75)],
    lines: [
      `Juste après, dans la même séance : ${min} min de vélo, elliptique ou marche rapide en côte (tapis incliné ou dehors).`,
      "Facile du début à la fin : ça ajoute du volume pour le moteur sans ajouter de chocs. C'est la première chose à retirer si tu es fatigué ou en retard.",
    ],
  };
}

export function sessionsFor(date: string, ctx: PlanContext): Session[] {
  const sessions = mainSessions(date, ctx);
  const min = crossMinutes(date);
  return min ? [...sessions, cross(min, ctx)] : sessions;
}

function mainSessions(date: string, ctx: PlanContext): Session[] {
  if (date === "2026-12-16" || date === "2026-12-17") return [SKIPPED];
  const phase = phaseFor(date);
  const week = Math.floor(daysBetween(mondayOf(phase.start), mondayOf(date)) / 7);
  const day = weekday(date);
  if (date >= GENEVA_START && date <= GENEVA_END) return phaseGeneva(date, ctx);
  switch (phase.id) {
    case "force":
      return phaseForce(week, day, ctx);
    case "base":
      return phaseBase(week, day, ctx);
    case "foot":
      return phaseFoot(week, day, ctx, date);
    case "dev":
      return phaseDev(week, day, ctx);
    case "prepa":
      return phasePrepa(week, day, ctx);
    case "affutage":
      return phaseAffutage(week, day, ctx);
    default:
      return phaseSaison(day, ctx);
  }
}

/** Semaine de la phase et décharge, pour retrouver la séance de salle d'un jour donné. */
export function gymSessionFor(date: string, ctx: PlanContext) {
  const s = sessionsFor(date, ctx).find((x) => x.kind === "gym" && x.gymId);
  if (!s || !s.gymId) return null;
  if (s.gymId === "pdcBas" || s.gymId === "pdcHaut") return gymSession(s.gymId, "force", 0, !!s.deload);
  const phase = phaseFor(date);
  const week = Math.floor(daysBetween(mondayOf(phase.start), mondayOf(date)) / 7);
  return gymSession(s.gymId, phase.id, phase.id === "saison" ? 0 : week, !!s.deload);
}

/** Étiquette courte pour la vue calendrier. */
export function shortLabel(s: Session): string {
  if (s.kind === "gym") return (s.template ?? "Salle").split(" · ")[0].replace("Upper", "Haut").replace("Lower", "Bas");
  switch (s.key) {
    case "cross":
      return `Vélo ${s.durationMin}′`;
    case "run-z2":
      return s.durationMin ? `Z2 ${s.durationMin}′` : "Z2";
    case "run-long":
      return s.durationMin ? `Long ${s.durationMin}′` : "Long";
    case "run-hiit":
      return s.title.replace("Fractionné ", "");
    case "run-1515":
      return /30\/30/.test(s.title) ? "30/30" : /10\/20/.test(s.title) ? "10/20" : "15/15";
    case "run-rsa":
      return "6×30 m";
    case "run-sprint":
      return "Sprint";
    case "test-3015":
      return "Test IFT";
    case "run-z1":
    case "recovery":
      return "Récup";
    default:
      return s.title.startsWith("Vol") ? "Vol" : "Repos";
  }
}

export interface DayPlan {
  date: string;
  sessions: Session[];
}

export function weekPlan(anyDate: string, ctx: PlanContext): DayPlan[] {
  const mon = mondayOf(anyDate);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i);
    return { date, sessions: sessionsFor(date, ctx) };
  });
}

export function phaseWeek(date: string): { phase: Phase; week: number; totalWeeks: number } {
  const phase = phaseFor(date);
  const week = Math.floor(daysBetween(mondayOf(phase.start), mondayOf(date)) / 7) + 1;
  // Phase « saison » sans fin : pas de nombre total de semaines (0).
  const totalWeeks = phase.id === "saison" ? 0 : Math.ceil((daysBetween(phase.start, phase.end) + 1) / 7);
  return { phase, week, totalWeeks };
}
