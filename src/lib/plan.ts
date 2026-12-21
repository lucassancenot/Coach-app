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

export const PHASES: Phase[] = [
  {
    id: "force",
    name: "Bloc de force",
    start: "2026-11-16",
    end: "2027-01-03",
    goal: "Monter la force maximale (4 séances de salle jusqu'au 17 déc.) et construire la base de course. Du 18 déc. au 3 janv. à Genève : pas de salle, on avance la base aérobie et on garde la force au poids du corps.",
    rules: [
      "Exercices de base en vagues : 4×6 → 4×5 → 5×4 → 4×3, charges calculées depuis ton 1RM estimé et le RIR visé. Pic de force la semaine du 14 déc.",
      "Séance combinée : sprints et sauts d'abord, charges lourdes ensuite, endurance à la fin. Le fractionné suit le haut du corps, jamais la veille des jambes.",
      "La course monte vite dès le 14 déc. : ~250 min, puis ~300 min par semaine à Genève. Un seul jour de repos par semaine (18 déc., 25 déc., 1er janv.).",
      "Genève (18 déc. → 3 janv.) : course le matin, poids du corps le soir (2 séances par jour possibles). Vitesse et pliométrie au terrain.",
    ],
  },
  {
    id: "base",
    name: "Gros moteur (Singapour)",
    start: "2027-01-04",
    end: "2027-02-28",
    goal: "Construire un gros moteur aérobie à Singapour. On commence fort : fractionné dès la semaine d'arrivée, ~300 min de course dès le 11 janvier, ~350 fin janvier. Salle : 3 séances, force maintenue lourde.",
    rules: [
      "Courses pilotées à la FC, pas à l'allure : tu cours aussi dur, même si le chrono est plus lent par temps chaud.",
      "Fractionnés et sprints avant 9 h ou après 19 h. Boire 500 ml dans l'heure avant, 400-800 ml/h pendant les sorties > 60 min.",
      "Le volume ajouté est du footing facile et de l'endurance sans impact (vélo, elliptique, marche en côte). Pas plus de 3 grosses séances de course par semaine, sprints compris.",
      "Salle : 3×4 à RIR 2 sur les exercices de base. 1 séance lourde par semaine suffit à maintenir la force (Rønnestad 2011).",
      "Semaine du 8 févr. = décharge. Douleur qui s'installe, ou charges et chronos qui baissent 2 semaines de suite : reviens à la semaine précédente.",
    ],
  },
  {
    id: "foot",
    name: "Répétition des efforts",
    start: "2027-03-01",
    end: "2027-05-09",
    goal: "Transformer le moteur en capacité à répéter les sprints (profil latéral), sans perdre le volume : ~350 min de course par semaine. Salle : 2 séances.",
    rules: [
      "Les intermittents se règlent sur ta VIFT (test 30-15 IFT).",
      "Sprint à vitesse maximale chaque semaine, avec de plus longs élans : repère 20 m lancés en 2,09 s = 34,5 km/h.",
      "3 grosses séances : lundi (vitesse), mardi (intermittent), samedi (sprints répétés). Le reste est facile.",
      "Semaines du 22 mars et du 19 avril = décharge (volume -30 %).",
    ],
  },
  {
    id: "dev",
    name: "Développement (Montréal)",
    start: "2027-05-10",
    end: "2027-06-27",
    goal: "Deuxième bloc de VO2max par temps plus frais et vitesse maximale.",
    rules: [
      "3 grosses séances : lundi (vitesse), mardi (4 min à 90-95 % FCmax), samedi (sprints répétés). Le reste est facile.",
      "Semaines du 31 mai et du 21 juin = décharge.",
    ],
  },
  {
    id: "prepa",
    name: "Préparation intense",
    start: "2027-06-28",
    end: "2027-07-25",
    goal: "Le bloc le plus dur : sprints répétés et intermittents courts au volume le plus élevé de l'année.",
    rules: [
      "Grosses séances à fond, footings vraiment faciles.",
      "4 semaines de charge, puis affûtage : la fatigue accumulée est voulue, la forme sort ensuite.",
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

/** Distance (m) à parcourir en `sec` secondes à un % de la VIFT (ligne droite). */
function dist(vift: number | null, pct: number, sec: number): string {
  if (!vift) return `≈ ${Math.round(pct * 100)} % de ta VIFT (fais le test 30-15 IFT pour avoir la distance exacte ; en attendant, effort très dur mais tenable sur toute la série)`;
  const m = Math.round(((vift * pct) / 3.6) * sec);
  return `${m} m en ${sec} s (${Math.round(pct * 100)} % de ta VIFT ${vift} km/h)`;
}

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
    lines: [g.focus, ...(mains.length ? [`Exercices de base : ${mains.join(" · ")}.`] : []), `${g.items.length} exercices, charges calculées dans l'onglet Salle.`, "Repos : 2-3 min sur les gros exercices, 60-90 s sur les petits.", ...extra],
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
    lines: [`${min} min entre ${z.z2[0]} et ${z.z2[1]} bpm. Tu dois pouvoir parler en phrases complètes.`, ...extra],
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
      `${min} min en Z2 (${z.z2[0]}-${z.z2[1]} bpm). Si la FC dépasse ${z.z2[1]}, ralentis ou marche.`,
      "Objectif : dérive cardiaque < 5 %.",
    ],
  };
}

function helgerud(reps: number, ctx: PlanContext, minutes = 4): Session {
  const z = zones(ctx.hrMax);
  return {
    kind: "run",
    key: "run-hiit",
    title: `Fractionné ${reps}×${minutes} min`,
    durationMin: 15 + reps * (minutes + 3),
    hr: z.helgerud,
    keySession: true,
    lines: [
      "Échauffement 12 min en Z1-Z2 + 3 accélérations de 15 s.",
      `${reps} × ${minutes} min à ${z.helgerud[0]}-${z.helgerud[1]} bpm (90-95 % FCmax, Helgerud 2001)${ctx.vift ? `, soit ~${Math.round(ctx.vift * 0.8 * 10) / 10} km/h (80 % VIFT) sur le plat` : ""}. La FC met 1-2 min à monter : ne pars pas trop vite.`,
      `Récupération 3 min de trot léger (~${Math.round(ctx.hrMax * 0.7)} bpm).`,
      "Retour au calme 5 min.",
    ],
  };
}

function test3015(): Session {
  return {
    kind: "test",
    key: "test-3015",
    title: "Test 30-15 IFT",
    keySession: true,
    lines: [
      "Sur terrain ou salle (40 m minimum) : 3 lignes (A, milieu, B) à 40 m d'écart, zones de tolérance de 3 m.",
      "Paliers de 30 s de course + 15 s de récup, en suivant la bande-son. Départ 8 km/h, +0,5 km/h par palier.",
      "Ta VIFT = la vitesse du dernier palier complété. Entre-la dans l'onglet Course : toutes les distances des fractionnés se recalculent.",
      "Échauffement 15 min avant. Pas de séance intense dans les 48 h qui précèdent.",
    ],
  };
}

function intermittent(series: number, minutes: number, ctx: PlanContext, pattern: "15/15" | "10/20" | "30/30" = "15/15", rsa = 0): Session {
  const [work] = pattern.split("/").map(Number);
  const pct = pattern === "10/20" ? 1.0 : pattern === "30/30" ? 0.9 : 0.95;
  const lines = [
    "Échauffement 12 min + gammes + 3 accélérations.",
    `${series} séries de ${minutes} min en ${pattern} (s course / s récup) : ${dist(ctx.vift, pct, work)}.`,
    "3 min de récup marchée entre les séries (Buchheit & Laursen 2013).",
  ];
  if (pattern === "30/30") lines[1] += " En navettes de 20 m : retire ~10 % de distance pour les demi-tours.";
  if (rsa > 0) lines.push(`Puis ${rsa} série(s) de 6 × 30 m en navette (15 + 15 m), départ toutes les 25 s, 4 min entre les séries (sprints répétés).`);
  return { kind: "run", key: "run-1515", title: `Intermittent ${pattern} · ${series}×${minutes} min${rsa ? " + sprints répétés" : ""}`, keySession: true, lines };
}

function maxSpeed(reps: number, cod = false, extra: string[] = []): Session {
  const lines = [
    "Échauffement 15 min : footing, gammes (montées de genoux, talons-fesses, foulées bondissantes), 3 accélérations progressives.",
    "3 × 20 m départ arrêté (accélération), récup 90 s.",
    `${reps} × 20 m lancés après 20 m d'élan : vitesse MAX (> 95 % de ta Vmax), récup complète 3 min. Stop si tu ralentis.`,
  ];
  if (cod) lines.push("6 × navette 5-10-5 (changements de direction), récup 90 s.");
  lines.push(
    "Sprinter vraiment vite chaque semaine protège les ischios : aucune blessure en match quand > 95 % Vmax était atteint 2 jours avant (Buchheit 2023).",
    ...extra,
  );
  return { kind: "run", key: "run-sprint", title: cod ? "Vitesse max + changements de direction" : "Vitesse max", keySession: true, lines };
}

/** Meilleure vitesse connue (Servette, M18) : repère des sprints lancés. */
const TOP_SPEED = 34.5;

/** Sprints lancés, élan et intensité qui montent par paliers : 0 = reprise, 3 = profil latéral complet. */
function sprint(stage: 0 | 1 | 2 | 3, reps: number, cod = false, extra: string[] = []): Session {
  const [run, fly, pct] = ([[20, 20, 92], [25, 20, 95], [30, 20, 100], [30, 30, 100]] as const)[stage];
  const t = (v: number) => (fly / ((TOP_SPEED * v) / 360)).toFixed(2).replace(".", ",");
  const lines = [
    "Échauffement 15 min : footing, gammes (montées de genoux, talons-fesses, foulées bondissantes), 3 accélérations progressives.",
    "3 × 10 m puis 2 × 20 m départ arrêté, récup 90 s.",
    `${reps} × ${fly} m lancés après ${run} m d'élan, ${pct === 100 ? "à vitesse MAXIMALE" : `à ~${pct} % : rapide mais relâché`}, récup complète 3 min. Stop si tu ralentis.`,
    `Repère sur ${fly} m (vidéo au ralenti) : ${pct === 100 ? `${t(100)} s = ${String(TOP_SPEED).replace(".", ",")} km/h, ta meilleure vitesse ; ${t(95)} s = 95 %` : `${t(pct)} s = ${pct} % de tes 34,5 km/h`}.`,
  ];
  if (cod) lines.push("6 × navette 5-10-5 (changements de direction), récup 90 s.");
  lines.push("Sprinter vite chaque semaine entretient la vitesse et prépare les ischios (Buchheit 2023).", ...extra);
  return { kind: "run", key: "run-sprint", title: cod ? "Vitesse + changements de direction" : "Vitesse", durationMin: 45, keySession: true, lines };
}

const EASY_END = (min: number) => `Pour finir : ${min} min de footing très facile en Z2.`;

function rsaEndurance(sets: number, ctx: PlanContext, easy = 35): Session {
  const z = zones(ctx.hrMax);
  return {
    kind: "run",
    key: "run-rsa",
    title: `Sprints répétés ${sets}×6 + endurance`,
    keySession: true,
    lines: [
      "Échauffement 15 min + gammes + 3 accélérations.",
      `${sets} séries de 6 × 30 m (navette 15 + 15 m), départ toutes les 25 s, 4 min de récup active entre les séries.`,
      `Puis ${easy} min en Z2 (${z.z2[0]}-${z.z2[1]} bpm) : courir sur des jambes fatiguées.`,
    ],
  };
}

function plyoShort(contacts: number): Session {
  return {
    kind: "run",
    key: "run-sprint",
    title: "Rappel vitesse + pliométrie",
    lines: [
      "Échauffement 12 min + gammes.",
      "3 × 20 m lancés à vitesse max, récup 3 min.",
      `Pliométrie ~${contacts} contacts : sauts groupés, bonds alternés, hops latéraux. Contacts courts, qualité max.`,
      "Séance courte (30 min) : on stimule, on ne fatigue pas.",
    ],
  };
}

function prevention(): string {
  return "Après la course : prévention 15 min (pont ischio une jambe talon sur un banc 2×8/côté, Copenhague 2×6/côté, mollets 2×15).";
}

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
      return [maxSpeed(deload ? 2 : 4, false, [FIRST, "Pas d'espace pour sprinter à la salle : fais-les juste avant d'entrer, ou 6 × 8 s en côte."]), gymS("basA", "force", week, deload)];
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
    "Optionnel, pour préparer Singapour : bain à 40 °C pendant 30-40 min ou sauna 20-30 min juste après la séance. 5-6 jours suffisent à amorcer l'acclimatation (Zurawlew 2016). Bois avant et pendant, sors si tu as des vertiges.";
  const pdc = (id: "pdcBas" | "pdcHaut", light = false) => gymS(id, "force", 0, light, [EVENING]);
  const terrain = (sprints: number, contacts: number, extra: string[] = []): Session => {
    const s = maxSpeed(sprints, true, [COLD, ...extra]);
    return {
      ...s,
      title: "Terrain · vitesse, appuis, pliométrie",
      lines: [...s.lines, `Puis pliométrie ~${contacts} contacts sur l'herbe : sauts groupés, bonds horizontaux enchaînés par 3, hops latéraux sur une jambe. Contacts courts, qualité max.`],
    };
  };
  const withLines = (s: Session, ...lines: string[]): Session => ({ ...s, lines: [...s.lines, ...lines] });
  const plan: Record<string, Session[]> = {
    "2026-12-18": [{ kind: "rest", key: "rest", title: "Vol Montréal → Genève", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Genève (+6 h) dès l'embarquement."] }],
    "2026-12-19": [SKIPPED],
    "2026-12-20": [SKIPPED],
    // Reprise après 5 jours sans entraînement (fin d'examens, voyage, décalage) : une semaine d'endurance fondamentale.
    "2026-12-21": [z2(45, ctx, ["Reprise : très facile, même sous la Z2 si le décalage pèse. Fait : 48 min à 115 bpm."], "Reprise · footing facile")],
    "2026-12-22": [z2(50, ctx, ["Dehors, à la lumière du jour : ça finit de recaler ton horloge."]), pdc("pdcBas", true)],
    "2026-12-23": [z2(50, ctx, ["6 lignes droites de 20 s à la fin, rapides mais relâchées : elles gardent les jambes vives sans fatiguer."])],
    "2026-12-24": [z2(60, ctx), pdc("pdcHaut", true)],
    "2026-12-25": [{ ...REST, lines: ["Noël : repos complet."] }],
    "2026-12-26": [longRun(75, ctx)],
    "2026-12-27": [z2(45, ctx, [prevention()]), pdc("pdcBas", true)],
    "2026-12-28": [z2(45, ctx, ["Veille du test : vraiment facile, 4 lignes droites de 20 s à la fin."]), pdc("pdcHaut")],
    "2026-12-29": [withLines(test3015(), "Premier test, décalé du 24 déc. : il sert de point de départ et règle tous tes intermittents. Fais-le reposé, après une semaine facile.", EASY_END(20), "Terrain gelé ou glissant : reporte au 30 déc. et fais le footing du 30 aujourd'hui."), pdc("pdcBas", true)],
    "2026-12-30": [terrain(5, 40), z2(30, ctx, ["Juste après les sprints, au terrain ou autour.", HEAT])],
    "2026-12-31": [withLines(intermittent(3, 8, ctx, "15/15"), HEAT), pdc("pdcHaut")],
    "2027-01-01": [{ ...REST, lines: ["Repos complet."] }],
    "2027-01-02": [withLines(longRun(80, ctx), HEAT), pdc("pdcBas", true)],
    "2027-01-03": [z2(30, ctx, ["Veille du vol : très facile, 4 lignes droites à la fin.", HEAT], "Footing léger · 30 min")],
  };
  return plan[date] ?? [REST];
}

function phaseBase(week: number, day: number, ctx: PlanContext, date: string): Session[] {
  // Semaine 1 : vol lundi, reprise complète dès jeudi (choix de l'athlète : démarrer fort).
  if (week === 0) {
    const hiit = helgerud(4, ctx);
    return [
      [{ ...REST, title: "Vol Genève → Singapour", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Singapour dès l'embarquement."] }],
      [z2(35, ctx, ["À ton arrivée, dehors, à la lumière du jour (7 h de décalage). Pas de sieste > 20 min."])],
      [z2(60, ctx, [prevention()])],
      [sprint(1, 4, false, [FIRST]), gymS("basA", "base", week, false)],
      [gymS("hautA", "base", week, false), { ...hiit, lines: [AFTER, "Vertiges, frissons ou nausées : arrête-toi et rafraîchis-toi.", ...hiit.lines] }],
      [longRun(75, ctx)],
      [REST],
    ][day];
  }
  const deload = week === 5; // semaine du 8 févr.
  const isTestDay = date === "2027-01-21" || date === "2027-02-25";
  const at = <T,>(v: T[]): T => v[week - 1]; // semaines 1 à 7
  const hiit = at([helgerud(4, ctx), helgerud(5, ctx), helgerud(6, ctx, 3), helgerud(6, ctx), helgerud(3, ctx), helgerud(5, ctx), helgerud(6, ctx)]);
  switch (day) {
    case 0:
      return [sprint(at([1, 1, 2, 2, 1, 2, 2] as const), at([5, 5, 4, 5, 3, 5, 5]), true, [FIRST]), gymS("basA", "base", week, deload)];
    case 1:
      return [gymS("hautA", "base", week, deload), { ...hiit, lines: [AFTER, ...hiit.lines] }];
    case 2:
      return [z2(at([65, 70, 75, 80, 45, 80, 80]), ctx, [prevention()])];
    case 3:
      return isTestDay
        ? [test3015(), gymS("basB", "base", week, true, ["Après le test, dans la même séance : version allégée, saute la pliométrie."])]
        : [gymS("basB", "base", week, deload), z2(at([35, 0, 40, 40, 20, 40, 0]), ctx, [AFTER])];
    case 4: {
      if (week === 2) return [z2(70, ctx, ["4 accélérations progressives de 20 s à la fin."])];
      // Sprints répétés dès fin janvier : point faible principal, introduits à petite dose.
      const it = intermittent(at([2, 0, 3, 3, 2, 3, 3]), at([8, 0, 7, 8, 6, 8, 8]), ctx, "15/15", week === 1 || deload ? 0 : 1);
      return [deload ? it : { ...it, lines: [...it.lines, EASY_END(15)] }];
    }
    case 5:
      return [longRun(at([80, 85, 90, 90, 60, 90, 90]), ctx)];
    default:
      return [REST];
  }
}

interface IntenseWeek {
  stage: 2 | 3;
  sprints: number;
  mid: Session; // grosse séance du mardi
  rsa: number; // séries de sprints répétés du samedi
  deload?: boolean;
}

/** Semaine type à partir de mars : 3 grosses séances de course (lun, mar, sam), 2 salles, le reste facile. */
function intenseWeek(phase: "foot" | "dev" | "prepa", week: number, day: number, ctx: PlanContext, w: IntenseWeek, isTestDay: boolean): Session[] {
  const d = !!w.deload;
  switch (day) {
    case 0:
      return [sprint(w.stage, w.sprints, true, [FIRST]), gymS("basA", phase, week, d)];
    case 1:
      return [d ? w.mid : { ...w.mid, lines: [...w.mid.lines, EASY_END(15)] }];
    case 2:
      return [gymS("hautA", phase, week, d), z2(d ? 30 : 50, ctx, [AFTER])];
    case 3:
      return isTestDay ? [test3015()] : [z2(d ? 50 : 90, ctx, ["4 lignes droites de 80 m à la fin."])];
    case 4:
      return [z2(d ? 30 : 60, ctx, ["Vraiment facile, en bas de la zone : la séance de samedi est la plus dure de la semaine.", prevention()])];
    case 5: {
      const m = rsaEndurance(w.rsa, ctx, d ? 25 : 35);
      return [{ ...m, lines: [...m.lines, `Avant les sprints répétés : 3 × 20 m lancés + pliométrie ~${d ? 20 : 40} contacts (sauts groupés, bonds, hops).`] }];
    }
    default:
      return [REST];
  }
}

function phaseFoot(week: number, day: number, ctx: PlanContext, date: string): Session[] {
  // Vol Singapour → Montréal : seule interruption, le reste de la semaine est normal.
  if (date === "2027-05-08") return [{ ...REST, title: "Vol Singapour → Montréal", lines: ["Bois beaucoup, marche dans l'avion toutes les 2 h. Cale-toi sur l'heure de Montréal dès l'embarquement."] }];
  if (date === "2027-05-09") return [z2(30, ctx, ["Le matin, à la lumière du jour, pour recaler ton horloge (12 h de décalage)."])];
  const i = (s: number, m: number, p: "15/15" | "10/20" | "30/30", r = 1) => intermittent(s, m, ctx, p, r);
  const plan: IntenseWeek[] = [
    { stage: 2, sprints: 4, mid: i(2, 8, "15/15"), rsa: 2 },
    { stage: 2, sprints: 5, mid: i(3, 7, "15/15"), rsa: 2 },
    { stage: 2, sprints: 5, mid: i(3, 8, "10/20"), rsa: 3 },
    { stage: 2, sprints: 3, mid: i(2, 6, "15/15", 0), rsa: 1, deload: true },
    { stage: 3, sprints: 4, mid: i(3, 8, "15/15"), rsa: 3 },
    { stage: 3, sprints: 5, mid: i(3, 6, "30/30"), rsa: 3 },
    { stage: 3, sprints: 5, mid: i(4, 7, "15/15"), rsa: 3 },
    { stage: 3, sprints: 3, mid: i(2, 6, "10/20", 0), rsa: 1, deload: true },
    { stage: 3, sprints: 5, mid: i(3, 8, "10/20"), rsa: 3 },
    { stage: 3, sprints: 5, mid: i(4, 7, "15/15"), rsa: 3 },
  ];
  return intenseWeek("foot", week, day, ctx, plan[week], date === "2027-03-25" || date === "2027-04-22");
}

function phaseDev(week: number, day: number, ctx: PlanContext, date: string): Session[] {
  const plan: IntenseWeek[] = [
    { stage: 2, sprints: 4, mid: helgerud(4, ctx), rsa: 2 },
    { stage: 3, sprints: 5, mid: helgerud(5, ctx), rsa: 3 },
    { stage: 3, sprints: 5, mid: helgerud(6, ctx), rsa: 3 },
    { stage: 3, sprints: 3, mid: helgerud(3, ctx), rsa: 1, deload: true },
    { stage: 3, sprints: 5, mid: helgerud(6, ctx, 3), rsa: 3 },
    { stage: 3, sprints: 5, mid: helgerud(6, ctx), rsa: 4 },
    { stage: 3, sprints: 3, mid: helgerud(3, ctx), rsa: 1, deload: true },
  ];
  return intenseWeek("dev", week, day, ctx, plan[week], date === "2027-06-03");
}

function phasePrepa(week: number, day: number, ctx: PlanContext): Session[] {
  const plan: IntenseWeek[] = [
    { stage: 3, sprints: 5, mid: intermittent(3, 8, ctx, "15/15", 1), rsa: 3 },
    { stage: 3, sprints: 5, mid: intermittent(3, 8, ctx, "10/20", 2), rsa: 4 },
    { stage: 3, sprints: 5, mid: intermittent(4, 7, ctx, "15/15", 2), rsa: 4 },
    { stage: 3, sprints: 5, mid: intermittent(3, 8, ctx, "10/20", 2), rsa: 4 },
  ];
  return intenseWeek("prepa", week, day, ctx, plan[week], false);
}

function phaseAffutage(week: number, day: number, ctx: PlanContext): Session[] {
  // Bosquet 2007 : volume -41 à -60 %, intensité maintenue, 8-14 jours.
  if (week === 0) {
    return [
      [sprint(3, 4, false, [FIRST]), gymS("basA", "affutage", week, false)],
      [intermittent(2, 6, ctx, "15/15")],
      [gymS("hautA", "affutage", week, false), z2(30, ctx, [AFTER])],
      [test3015()],
      [z2(25, ctx)],
      [rsaEndurance(2, ctx)],
      [REST],
    ][day];
  }
  return [
    [sprint(3, 3, false, [FIRST]), gymS("basA", "affutage", week, true)],
    [intermittent(2, 5, ctx, "15/15")],
    [z2(30, ctx, ["4 lignes droites."])],
    [plyoShort(20)],
    [REST],
    [intermittent(1, 6, ctx, "15/15")],
    [z2(20, ctx, ["Veille de l'essai : très facile, 4 lignes droites. Sommeil et glucides."])],
  ][day];
}

function phaseSaison(day: number, ctx: PlanContext): Session[] {
  return [
    [sprint(2, 4, false, [FIRST]), gymS("basA", "saison", 0, false)],
    [intermittent(2, 8, ctx, "15/15", 1)],
    [gymS("hautA", "saison", 0, false), z2(30, ctx, [AFTER, prevention()])],
    [sprint(2, 3, true, [])],
    [{ ...REST, lines: ["Repos complet."] }],
    [rsaEndurance(2, ctx)],
    [REST],
  ][day];
}

/**
 * Endurance sans impact (vélo, elliptique, marche en côte) ajoutée aux séances du jour : elle monte le volume
 * aérobie jusqu'à ~12 h/sem sans ajouter de foulées aux tendons. Minutes du lundi au dimanche.
 */
function crossMinutes(date: string): number {
  const geneva: Record<string, number> = {};
  if (date <= GENEVA_END) return geneva[date] ?? 0;
  if (date === "2027-05-08" || date === "2027-05-09") return 0;
  const phase = phaseFor(date);
  const week = Math.floor(daysBetween(mondayOf(phase.start), mondayOf(date)) / 7);
  const day = weekday(date);
  if (phase.id === "base") {
    const full = [30, 0, 45, 30, 45, 30, 0];
    return [[0, 0, 30, 0, 0, 0, 0], [30, 0, 45, 0, 30, 0, 0], [30, 0, 45, 0, 45, 0, 0], full, full, [0, 0, 40, 0, 0, 0, 0], full, [30, 0, 45, 0, 45, 30, 0]][week][day];
  }
  if (phase.id === "foot" || phase.id === "dev" || phase.id === "prepa") {
    const deload = (phase.id === "foot" && (week === 3 || week === 7)) || (phase.id === "dev" && (week === 3 || week === 6));
    return (deload ? [0, 0, 30, 0, 30, 0, 0] : [45, 30, 45, 30, 45, 30, 0])[day];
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
      return phaseBase(week, day, ctx, date);
    case "foot":
      return phaseFoot(week, day, ctx, date);
    case "dev":
      return phaseDev(week, day, ctx, date);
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
