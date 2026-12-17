/**
 * Programme de salle écrit par le coach, phase par phase.
 *
 * Logique :
 * - Exercices de base en vagues (volume puis intensité), charges calculées depuis le 1RM estimé
 *   et le RIR visé (Helms et al. 2016 : prescription par RIR).
 * - Force développée en préparation (2 séances jambes/sem), maintenue ensuite : 1 séance lourde
 *   par semaine suffit à conserver force et sprint pendant 12 semaines (Rønnestad et al. 2011).
 * - Pliométrie 2×/sem : améliore saut, sprint et changements de direction (Ramirez-Campillo 2020,
 *   Oliver 2024, méta-analyses).
 * - Prévention : curl ischio à accent excentrique (Nordic impossible dans la salle ; van der Horst 2015) et Copenhagen (Harøy 2019 : -41 % de problèmes à l'aine).
 * - Toujours ≥ 6 h entre une séance de jambes lourde et un travail d'endurance intense (Robineau 2016).
 */
import type { Phase } from "./plan";

export type RxType = "load" | "bodyweight" | "reps" | "plyo"; // reps = au poids du corps, sans charge à calculer

export interface Rx {
  exercise: string;
  sets: number;
  reps: number; // répétitions visées (par jambe/côté si précisé)
  rir: number; // répétitions en réserve visées
  type: RxType;
  note?: string;
  main?: boolean; // exercice de base (vagues)
}

export interface GymSession {
  title: string;
  focus: string;
  items: Rx[];
}

type PhaseId = Phase["id"];

// Vague des exercices de base : [séries, reps, RIR] selon la semaine de la phase.
const FORCE_WAVE: [number, number, number][] = [
  [4, 6, 3], // sem. du 16 nov.
  [4, 6, 3], // 23 nov. : prise en main du nouveau programme
  [4, 5, 2], // 30 nov.
  [5, 4, 2], // 7 déc.
  [4, 3, 1], // 14 déc. : pic d'intensité, volume réduit (gains de force qui plafonnent vers 4 séries/sem, Pelland 2025)
  [3, 3, 1], // 21 déc. : pic d'intensité
  [2, 5, 4], // 28 déc. : décharge + départ
];

function mainWave(phase: PhaseId, week: number, deload: boolean): [number, number, number] {
  if (deload) return [2, 4, 4];
  switch (phase) {
    case "force":
      return FORCE_WAVE[Math.max(0, Math.min(week, FORCE_WAVE.length - 1))];
    case "base":
      return week === 0 ? [2, 5, 3] : [3, 4, 2]; // reprise après 2 semaines et demie sans salle, puis lourd
    case "dev":
      return [3, 4, 2];
    case "foot":
    case "prepa":
      return [3, 3, 2];
    case "affutage":
      return [2, 3, 3];
    default:
      return [2, 3, 2];
  }
}

function main(exercise: string, wave: [number, number, number], type: RxType = "load", note?: string): Rx {
  return { exercise, sets: wave[0], reps: wave[1], rir: wave[2], type, main: true, note };
}

function acc(exercise: string, sets: number, reps: number, rir = 2, note?: string, type: RxType = "load"): Rx {
  return { exercise, sets, reps, rir, type, note };
}

function plyo(exercise: string, sets: number, reps: number, note: string): Rx {
  return { exercise, sets, reps, rir: 0, type: "plyo", note };
}

/**
 * Curl ischio à accent excentrique, à la place du Nordic (pas de point d'ancrage dans la salle).
 * Le Nordic reste l'exercice le mieux étudié (van der Horst 2015) ; le travail excentrique lourd
 * des ischios en est l'alternative la plus proche.
 */
function hamstringEcc(phase: PhaseId, week: number, deload: boolean): Rx {
  let d: [number, number] = [3, 6];
  if (phase === "force") d = week <= 1 ? [3, 8] : [3, 6];
  else if (phase !== "base") d = [2, 6];
  if (deload) d = [2, 6];
  return {
    exercise: "Curl ischio",
    sets: d[0],
    reps: d[1],
    rir: deload ? 3 : 2,
    type: "load",
    note: "Accent excentrique : monte en 1 s, redescends en 3-4 s en résistant. Si la machine le permet, monte à deux jambes et redescends sur une seule.",
  };
}

function copenhague(phase: PhaseId, week: number, deload: boolean): Rx {
  let d: [number, number, string] = [2, 8, "levier long (pied sur le banc)"];
  if (phase === "force") {
    if (week <= 1) d = [2, 5, "levier court (genou sur le banc)"];
    else if (week <= 3) d = [2, 8, "levier court (genou sur le banc)"];
    else d = [3, 6, "levier long (pied sur le banc)"];
  } else if (phase !== "base") d = [2, 6, "levier long (pied sur le banc)"];
  if (deload) d = [1, 6, d[2]];
  return { exercise: "Copenhague", sets: d[0], reps: d[1], rir: 2, type: "reps", note: `Par côté, ${d[2]}. 2 s en haut.` };
}

function plyoContacts(phase: PhaseId, week: number, deload: boolean): number {
  let c = 60;
  if (phase === "force") c = week <= 2 ? 40 : 60;
  else if (phase === "base") c = 70;
  else if (phase === "foot" || phase === "dev" || phase === "prepa") c = 90;
  else c = 40;
  return deload ? Math.round(c / 2) : c;
}

export type GymId = "basA" | "hautA" | "basB" | "hautB" | "pdcBas" | "pdcHaut";

/**
 * Genève (18 déc. → 3 janv.) : pas de salle. Séances au poids du corps à la maison ou au terrain.
 * Moins de 4 semaines sans charge lourde : la force maximale baisse peu chez un athlète entraîné
 * (Mujika & Padilla 2000) ; on garde un stimulus proche de l'échec et le travail explosif.
 */
function bodyweightSession(id: "pdcBas" | "pdcHaut", light: boolean): GymSession {
  const s = light ? 2 : 3;
  if (id === "pdcBas") {
    return {
      title: "Poids du corps · Bas",
      focus: "Maintenir force et masse des jambes sans salle : unilatéral proche de l'échec, ischios, adducteurs.",
      items: [
        acc("Fentes bulgares (sac)", s, 10, 1, "Par jambe, pied arrière sur une chaise. Sac à dos lesté (livres, bouteilles). Si tu dépasses 15 reps, ajoute du poids ou fais 3 s de descente.", "reps"),
        acc("Squat une jambe assisté", s, 5, 2, "Par jambe. Tiens-toi à un montant, descends sur une chaise basse en 3 s. Retire l'aide quand c'est facile.", "reps"),
        acc("Nordic curl", s, 5, 2, "Pieds bloqués sous un canapé lourd ou tenus par quelqu'un, genoux sur un coussin. Descends le plus lentement possible, repousse-toi avec les mains en bas.", "reps"),
        acc("RDL une jambe (sac)", s, 8, 2, "Par jambe. Dos neutre, hanche vers l'arrière, sac dans la main opposée.", "reps"),
        acc("Copenhague", 2, 8, 2, "Par côté, pied sur le canapé ou une chaise (levier long). 2 s en haut.", "reps"),
        acc("Mollets une jambe", s, 15, 1, "Par jambe, sur une marche. 1 s en bas, montée explosive.", "reps"),
      ],
    };
  }
  return {
    title: "Poids du corps · Haut",
    focus: "Maintenir le haut du corps : poussée, tirage, épaules, gainage.",
    items: [
      acc("Tractions", s + 1, 8, 2, "Amplitude complète. Si 8 reps laissent plus de 2 en réserve, ajoute un sac lesté ou fais 3 s de descente.", "reps"),
      acc("Pompes pieds surélevés", s + 1, 12, 1, "Pieds sur une chaise. Sac sur le dos si tu dépasses 20 reps. Pompes à une main assistée si possible pour le côté faible.", "reps"),
      acc("Rowing inversé", s, 10, 2, "Sous une table solide ou une barre basse, corps gainé. Pause 1 s en haut.", "reps"),
      acc("Pompes piquées", s, 8, 2, "Hanches hautes, tête vers le sol : remplace le développé militaire.", "reps"),
      acc("Pompes diamant", 2, 12, 2, "Mains rapprochées : triceps.", "reps"),
      acc("Y-T-W au sol", 2, 8, 2, "Allongé sur le ventre, chaque lettre = 1 rep, 2 s en haut : arrière d'épaule (remplace le face pull).", "reps"),
      acc("Planche latérale", 2, 30, 2, "Secondes par côté, hanches hautes : gainage anti-rotation.", "reps"),
    ],
  };
}

/** Séance de salle du programme pour une phase et une semaine données. */
export function gymSession(id: GymId, phase: PhaseId, week: number, deload: boolean): GymSession {
  if (id === "pdcBas" || id === "pdcHaut") return bodyweightSession(id, deload);
  const w = mainWave(phase, week, deload);
  const contacts = plyoContacts(phase, week, deload);
  const half = Math.round(contacts / 2);

  if (phase === "force") {
    switch (id) {
      case "basA":
        return {
          title: "Bas A · Force",
          focus: "Force maximale des jambes, chaîne postérieure, prévention ischios.",
          items: [
            plyo("Box jump", 3, 3, "Potentialisation : saut max, réception douce, 60 s de récup. Qualité avant tout."),
            main("Hack squat", w),
            acc("RDL", 3, 6, 2, "Dos neutre, descente jusqu'à mi-tibia, hanches vers l'arrière."),
            hamstringEcc(phase, week, deload),
            acc("Fentes bulgares", 2, 6, 2, "Par jambe. Charge = haltères (total ou par main, reste constant)."),
            acc("Mollets", 2, 10, 2, "Pause 1 s en bas, montée explosive."),
          ],
        };
      case "hautA":
        return {
          title: "Haut A · Force",
          focus: "Force du haut du corps, équilibre poussée/tirage, gainage.",
          items: [
            main("Développé couché haltères", w, "load", "Charge = poids d'UN haltère. Commence par ton côté faible : le côté fort fait le même nombre de reps, pas plus. RIR jugé sur le côté faible."),
            main("Tractions lestées", w, "bodyweight", "Charge = lest ajouté. Amplitude complète."),
            acc("Rowing", 3, 6, 2, "Rowing T-bar, pause 1 s contre la poitrine."),
            acc("Développé militaire", 2, 6, 2),
            acc("Face pull", 2, 12, 2),
            acc("Pallof press", 2, 10, 2, "Par côté. Anti-rotation : le bassin ne bouge pas."),
          ],
        };
      case "basB":
        return {
          title: "Bas B · Puissance",
          focus: "Puissance, élasticité, unilatéral, adducteurs.",
          items: [
            plyo("Bonds horizontaux", 3, Math.max(3, Math.round(half / 3)), `~${contacts} contacts au total avec les hops. Enchaîne 3 bonds, stabilise la réception.`),
            plyo("Hops latéraux", 3, Math.max(4, Math.round(half / 3)), "Par jambe, contacts courts et réactifs."),
            main("Hip thrust", w, "load", "Pause 1 s en haut, bassin en rétroversion."),
            copenhague(phase, week, deload),
            acc("Presse à cuisses", 2, 8, 2),
            acc("Curl ischio iso 4 s", 2, 6, 2, "Tenir 4 s en position raccourcie à chaque répétition."),
            acc("Mollets assis", 2, 12, 2),
          ],
        };
      default:
        return {
          title: "Haut B · Hypertrophie",
          focus: "Volume pour la masse musculaire du haut du corps.",
          items: [
            acc("Développé incliné", deload ? 2 : 3, 8, deload ? 4 : 2),
            acc("Rowing haltère unilatéral", deload ? 2 : 3, 8, deload ? 4 : 2, "Par bras."),
            acc("Dips", deload ? 2 : 3, 8, deload ? 4 : 2, "Charge = lest ajouté (0 au poids du corps).", "bodyweight"),
            acc("Arrière d'épaule", 2, 12, 2),
            acc("Curl biceps", 2, 10, 2),
          ],
        };
    }
  }

  // Phases suivantes : 3 séances (base), puis 2 (à partir de mars).
  if (id === "basA" || id === "basB") {
    if (phase === "base" && id === "basB") {
      return {
        title: "Bas B · Puissance",
        focus: "Puissance et élasticité, entretien de la force unilatérale.",
        items: [
          plyo("Bonds horizontaux", 3, Math.max(3, Math.round(half / 3)), `~${contacts} contacts au total avec les hops.`),
          plyo("Hops latéraux", 3, Math.max(4, Math.round(half / 3)), "Par jambe, contacts courts."),
          main("Hip thrust", w),
          acc("Fentes bulgares", deload ? 2 : 3, 6, 2, "Par jambe."),
          acc("Curl ischio iso 4 s", 2, 6, 2),
          copenhague(phase, week, deload),
          acc("Mollets assis", 2, 12, 2),
        ],
      };
    }
    return {
      title: phase === "base" ? "Bas A · Force" : "Bas · Force-puissance",
      focus:
        phase === "base"
          ? "Maintenir la force lourde avec un volume réduit (Rønnestad 2011)."
          : "Contraste : charge lourde puis saut, pour transférer la force en vitesse.",
      items: [
        plyo("Box jump", 3, 3, phase === "base" ? "Potentialisation, 60 s de récup." : "En contraste : 1 série de box jump juste après chaque série de hack squat."),
        main("Hack squat", w),
        phase === "base" ? acc("RDL", deload ? 2 : 3, 5, 2) : main("Hip thrust", w),
        ...(phase === "base" ? [] : [acc("Fentes bulgares", 2, 6, 2, "Par jambe.")]),
        hamstringEcc(phase, week, deload),
        copenhague(phase, week, deload),
        acc("Mollets", 2, 10, 2),
      ],
    };
  }
  return {
    title: phase === "base" ? "Haut · Complet" : "Haut · Maintien",
    focus: "Maintenir la force du haut du corps avec un minimum de fatigue.",
    items: [
      main("Développé couché haltères", w, "load", "Charge = poids d'UN haltère. Commence par ton côté faible : le côté fort fait le même nombre de reps, pas plus. RIR jugé sur le côté faible."),
      main("Tractions lestées", w, "bodyweight", "Charge = lest ajouté."),
      acc("Développé militaire", 2, 6, 2),
      acc("Rowing haltère unilatéral", phase === "base" ? 3 : 2, 8, 2, "Par bras."),
      acc("Face pull", 2, 12, 2),
      ...(phase === "base" ? [acc("Pallof press", 2, 10, 2, "Par côté.")] : []),
    ],
  };
}

/** Variante notée entre parenthèses à la fin du nom : « Rowing (machine horizontale) ». */
const VARIANT = /\s*\(([^()]*)\)\s*$/;

/** Exercice de base, sans la variante. */
export function baseExercise(name: string): string {
  return name.replace(VARIANT, "").trim();
}

export function variantOf(name: string): string | null {
  return name.match(VARIANT)?.[1]?.trim() || null;
}

export function withVariant(base: string, variant: string): string {
  const v = variant.trim().replace(/[()]/g, "");
  return v ? `${base} (${v})` : base;
}

/** Groupe musculaire principal de chaque exercice (pour le volume hebdomadaire). */
export const MUSCLE: Record<string, string> = {
  "Hack squat": "Quadriceps",
  "Presse à cuisses": "Quadriceps",
  "Fentes bulgares": "Quadriceps",
  RDL: "Ischios-fessiers",
  "Hip thrust": "Ischios-fessiers",
  "Curl ischio": "Ischios-fessiers",
  "Curl ischio iso 4 s": "Ischios-fessiers",
  "Nordic curl": "Ischios-fessiers",
  Copenhague: "Tronc-adducteurs",
  "Pallof press": "Tronc-adducteurs",
  Mollets: "Mollets",
  "Mollets assis": "Mollets",
  "Développé couché": "Pectoraux",
  "Développé couché haltères": "Pectoraux",
  "Développé incliné": "Pectoraux",
  "Chest press": "Pectoraux",
  "Chest press unilatéral": "Pectoraux",
  "Développé décliné": "Pectoraux",
  Dips: "Pectoraux",
  "Tractions lestées": "Dos",
  Rowing: "Dos",
  "Rowing haltère unilatéral": "Dos",
  "Développé militaire": "Épaules",
  "Face pull": "Épaules",
  "Arrière d'épaule": "Épaules",
  "Fentes bulgares (sac)": "Quadriceps",
  "Squat une jambe assisté": "Quadriceps",
  "RDL une jambe (sac)": "Ischios-fessiers",
  "Mollets une jambe": "Mollets",
  Tractions: "Dos",
  "Rowing inversé": "Dos",
  "Pompes pieds surélevés": "Pectoraux",
  "Pompes diamant": "Bras",
  "Pompes piquées": "Épaules",
  "Y-T-W au sol": "Épaules",
  "Planche latérale": "Tronc-adducteurs",
  "Curl biceps": "Bras",
  "Extension triceps": "Bras",
};

export const MUSCLE_GROUPS = ["Quadriceps", "Ischios-fessiers", "Mollets", "Tronc-adducteurs", "Pectoraux", "Dos", "Épaules", "Bras"];
