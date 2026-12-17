/**
 * Analyse des séances de course : type de séance, efforts (tours Strava), comparaison
 * avec la dernière séance du même type et séries de progression par type.
 *
 * Précision des mesures : dehors, le GPS se trompe de quelques pour cent (virages de piste) ;
 * en mode intérieur (tapis, piste couverte), la distance vient de l'accéléromètre du poignet (~5 %). Un écart de distance ou de
 * vitesse sous ~3 % entre deux séances est donc traité comme du bruit, pas comme un progrès.
 * La FC varie aussi d'un jour à l'autre (sommeil, chaleur) : ±3 bpm = bruit.
 */
import { sessionsFor, zones, type PlanContext } from "./plan";

export type RunKind = "footing" | "long" | "hiit" | "intermittent" | "sprint" | "rsa" | "test" | "recovery" | "other";

export const KIND_LABEL: Record<RunKind, string> = {
  footing: "Footing",
  long: "Sortie longue",
  hiit: "Fractionné long",
  intermittent: "Intermittent",
  sprint: "Sprints",
  rsa: "Sprints répétés",
  test: "Test 30-15",
  recovery: "Récupération",
  other: "Course",
};

/** Mots-clés reconnus dans le nom Strava : ils passent avant tout le reste. */
export const NAME_KEYWORDS: [RegExp, RunKind][] = [
  [/30-?15|\btest\b/i, "test"],
  [/r[ée]p[ée]t|\brsa\b/i, "rsa"],
  [/sprint|vitesse/i, "sprint"],
  [/\b(15|10|30)\s*\/\s*(15|20|30)\b|intermittent/i, "intermittent"],
  [/\d\s*[x×]\s*\d|fraction|seuil|helgerud|vma/i, "hiit"],
  [/\blongue?\b|\blong run\b/i, "long"],
  [/r[ée]cup|\bz1\b/i, "recovery"],
  [/footing|\bz2\b|endurance|easy/i, "footing"],
];

const PLAN_KIND: Record<string, RunKind> = {
  "run-z2": "footing",
  "run-long": "long",
  "run-hiit": "hiit",
  "run-1515": "intermittent",
  "run-sprint": "sprint",
  "run-rsa": "rsa",
  "test-3015": "test",
  "run-z1": "recovery",
};

export interface Lap {
  d: number; // m
  t: number; // s
  hr: number | null;
  mx: number | null;
  v: number; // km/h
  elev: number; // m
}

export interface RunLike {
  id: number;
  startDate: string;
  name: string;
  type: string;
  distance: number;
  movingTime: number;
  elevationGain: number | null;
  avgHr: number | null;
  avgSpeed: number | null;
  zoneSeconds: string | null;
  decoupling: number | null;
  laps: string | null;
  trainer: boolean | null;
}

export function parseLaps(r: RunLike): Lap[] {
  if (!r.laps) return [];
  try {
    return JSON.parse(r.laps) as Lap[];
  } catch {
    return [];
  }
}

/** Part du temps en Z4-Z5. */
function highShare(r: RunLike): number {
  if (!r.zoneSeconds) return 0;
  const z = JSON.parse(r.zoneSeconds) as number[];
  const tot = z.reduce((a, b) => a + b, 0);
  return tot ? (z[3] + z[4]) / tot : 0;
}

/**
 * Type de séance : nom Strava d'abord, puis le plan du jour (vérifié par les données),
 * puis les données seules.
 */
export function classify(r: RunLike, ctx: PlanContext): { kind: RunKind; source: "nom" | "plan" | "données" } {
  for (const [re, k] of NAME_KEYWORDS) if (re.test(r.name)) return { kind: k, source: "nom" };
  const intense = highShare(r) >= 0.12;
  const minutes = r.movingTime / 60;
  const planned = sessionsFor(r.startDate.slice(0, 10), ctx)
    .map((s) => PLAN_KIND[s.key])
    .filter((k): k is RunKind => !!k);
  const plannedIntense = planned.find((k) => k !== "footing" && k !== "long" && k !== "recovery");
  // Sprints et test : peu de temps en Z4-5 (efforts très courts), on suit le plan.
  if (plannedIntense === "sprint" || plannedIntense === "test") return { kind: plannedIntense, source: "plan" };
  // Le plan dit « intense » et les données le confirment.
  if (plannedIntense && intense) return { kind: plannedIntense, source: "plan" };
  if (!intense && planned.some((k) => k === "footing" || k === "long" || k === "recovery")) {
    const k = planned.find((x) => x === "footing" || x === "long" || x === "recovery")!;
    return { kind: k === "footing" && minutes >= 70 ? "long" : k, source: "plan" };
  }
  // Données seules.
  if (intense) {
    const efforts = hiitEfforts(parseLaps(r));
    if (efforts.length >= 2) return { kind: "hiit", source: "données" };
    // Vitesse moyenne basse avec beaucoup de Z4-5 : séance hachée (sprints ou intermittents).
    return { kind: (r.avgSpeed ?? 0) * 3.6 < 7 ? "sprint" : "intermittent", source: "données" };
  }
  return { kind: minutes >= 70 ? "long" : minutes < 30 ? "recovery" : "footing", source: "données" };
}

/** Efforts d'un fractionné long : tours de 2 à 7 min nettement plus rapides que les autres. */
export function hiitEfforts(laps: Lap[]): Lap[] {
  if (laps.length < 3) return [];
  const speeds = laps.map((l) => l.v).sort((a, b) => a - b);
  const median = speeds[Math.floor(speeds.length / 2)];
  const cand = laps.filter((l) => l.t >= 110 && l.t <= 420 && l.v >= median * 1.1);
  if (cand.length < 2) return [];
  // Même durée à ±15 % autour de la durée la plus fréquente.
  const ref = [...cand].sort((a, b) => a.t - b.t)[Math.floor(cand.length / 2)].t;
  return cand.filter((l) => Math.abs(l.t - ref) <= ref * 0.15);
}

/** Séries d'un intermittent ou de sprints répétés : tours de 4 à 12 min (un tour par série). */
function seriesLaps(laps: Lap[], minS = 150, maxS = 720): Lap[] {
  if (laps.length < 3) return [];
  // Tour d'échauffement et de retour au calme exclus : premier et dernier tour.
  return laps.slice(1, -1).filter((l) => l.t >= minS && l.t <= maxS && (l.hr ?? 0) > 0);
}

export interface Analysis {
  kind: RunKind;
  source: "nom" | "plan" | "données";
  where: "intérieur" | "plat" | "vallonné";
  efforts: Lap[]; // efforts (fractionné) ou séries (intermittent, sprints répétés)
  effortLabel: string; // « Effort » ou « Série »
  meanSpeed: number | null; // km/h, moyenne des efforts (fractionné) ou de la sortie (footing)
  meanHr: number | null;
  meanDist: number | null; // m par effort
  fade: number | null; // % de vitesse perdue entre le 1er et le dernier effort
  mPerBeat: number | null; // footing : mètres parcourus par battement cardiaque
  elevPerKm: number;
  hrTarget: [number, number] | null; // cible de FC des efforts
  notes: string[]; // constats factuels
}

export function analyze(r: RunLike, ctx: PlanContext): Analysis {
  const { kind, source } = classify(r, ctx);
  const laps = parseLaps(r);
  const elevPerKm = r.distance > 0 ? ((r.elevationGain ?? 0) / r.distance) * 1000 : 0;
  const where = r.trainer ? "intérieur" : elevPerKm > 8 ? "vallonné" : "plat";
  const z = zones(ctx.hrMax);
  const notes: string[] = [];
  const a: Analysis = {
    kind,
    source,
    where,
    efforts: [],
    effortLabel: "Effort",
    meanSpeed: null,
    meanHr: null,
    meanDist: null,
    fade: null,
    mPerBeat: null,
    elevPerKm: Math.round(elevPerKm * 10) / 10,
    hrTarget: null,
    notes,
  };
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

  if (kind === "hiit") {
    a.efforts = hiitEfforts(laps);
    a.hrTarget = z.helgerud;
    if (a.efforts.length) {
      a.meanSpeed = round1(avg(a.efforts.map((e) => e.v))!);
      a.meanDist = Math.round(avg(a.efforts.map((e) => e.d))!);
      const hrs = a.efforts.map((e) => e.hr).filter((h): h is number => h != null);
      a.meanHr = hrs.length ? Math.round(avg(hrs)!) : null;
      const first = a.efforts[0].v;
      const last = a.efforts[a.efforts.length - 1].v;
      a.fade = Math.round(((last - first) / first) * 1000) / 10;
      const peaks = a.efforts.map((e) => e.mx ?? 0);
      const reached = peaks.filter((p) => p >= z.helgerud[0]).length;
      notes.push(
        reached === a.efforts.length
          ? `FC cible (${z.helgerud[0]}-${z.helgerud[1]}) atteinte sur les ${a.efforts.length} efforts.`
          : `FC cible (≥ ${z.helgerud[0]} bpm) atteinte sur ${reached} effort(s) sur ${a.efforts.length} : ${reached === 0 ? "l'intensité était trop basse" : "les autres étaient un peu en dessous"}.`,
      );
      if (a.meanHr != null && a.meanHr < z.helgerud[0] - 4)
        notes.push(`FC moyenne des efforts ${a.meanHr} bpm : elle monte pendant 1-2 min, donc une moyenne vers ${z.helgerud[0] - 4}-${z.helgerud[0]} reste correcte si la fin de chaque effort est dans la cible.`);
      if (Math.abs(a.fade) < 3) notes.push("Vitesse régulière du premier au dernier effort (moins de 3 % d'écart) : bon dosage.");
      else if (a.fade <= -3) notes.push(`Tu as perdu ${Math.abs(a.fade)} % de vitesse entre le premier et le dernier effort : départ un peu rapide, ou fatigue.`);
      else notes.push(`Dernier effort ${a.fade} % plus rapide que le premier : tu pouvais partir un peu plus vite.`);
    } else {
      notes.push("Je ne retrouve pas les efforts dans les tours : appuie sur « tour » au début et à la fin de chaque effort.");
    }
  } else if (kind === "intermittent" || kind === "rsa") {
    a.efforts = seriesLaps(laps, kind === "rsa" ? 90 : 150);
    a.effortLabel = "Série";
    if (a.efforts.length) {
      const hrs = a.efforts.map((e) => e.hr!).filter(Boolean);
      a.meanHr = Math.round(avg(hrs)!);
      a.meanDist = Math.round(avg(a.efforts.map((e) => e.d))!);
      a.meanSpeed = round1(avg(a.efforts.map((e) => e.v))!);
      const drift = hrs[hrs.length - 1] - hrs[0];
      notes.push(
        `FC moyenne des séries ${a.meanHr} bpm (${Math.round((a.meanHr / ctx.hrMax) * 100)} % FCmax)${hrs.length > 1 ? `, ${drift >= 0 ? "+" : ""}${drift} bpm entre la première et la dernière` : ""}.`,
      );
      notes.push("Récupérations comprises dans les séries : la distance sert à comparer d'une séance à l'autre, pas à juger l'allure des efforts.");
    } else {
      notes.push("Je ne retrouve pas les séries : appuie sur « tour » au début et à la fin de chaque série.");
    }
  } else if (kind === "footing" || kind === "long" || kind === "recovery") {
    a.meanSpeed = r.avgSpeed ? round1(r.avgSpeed * 3.6) : null;
    a.meanHr = r.avgHr ? Math.round(r.avgHr) : null;
    if (r.avgSpeed && r.avgHr) a.mPerBeat = Math.round(((r.avgSpeed * 60) / r.avgHr) * 100) / 100;
    if (a.meanHr != null && kind !== "recovery") {
      if (a.meanHr > z.z2[1]) notes.push(`FC moyenne ${a.meanHr} bpm, au-dessus de la Z2 (≤ ${z.z2[1]}) : trop rapide pour un footing.`);
      else if (a.meanHr < z.z2[0]) notes.push(`FC moyenne ${a.meanHr} bpm, sous la Z2 : très facile, ça compte quand même.`);
      else notes.push(`FC moyenne ${a.meanHr} bpm, dans la Z2 (${z.z2[0]}-${z.z2[1]}).`);
    }
    if (where === "vallonné") notes.push(`Parcours vallonné (${a.elevPerKm} m de montée par km) : vitesse et dérive cardiaque ne se comparent qu'au même parcours.`);
    else if (r.decoupling != null) {
      notes.push(
        r.decoupling > 5
          ? `Dérive cardiaque ${r.decoupling} % (> 5 %) : la FC a monté à vitesse égale en 2e moitié (chaleur, fatigue ou départ trop rapide).`
          : `Dérive cardiaque ${r.decoupling} % : FC stable sur toute la sortie.`,
      );
    }
  } else if (kind === "sprint") {
    notes.push("Sur 20-30 m, la montre ne mesure pas ta vitesse de pointe : chronomètre-toi en vidéo. Ici je regarde seulement la charge cardio.");
  }
  if (where === "intérieur") notes.push("Mode intérieur (tapis ou piste couverte) : la distance vient de l'accéléromètre du poignet, précis à ~5 % près. Les écarts plus petits sont du bruit.");
  return a;
}

function round1(x: number) {
  return Math.round(x * 10) / 10;
}

/** Deux séances sont-elles comparables (même type, même structure) ? */
function comparable(a: Analysis, b: Analysis): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "hiit") {
    if (!a.efforts.length || !b.efforts.length) return false;
    const ta = a.efforts[0].t;
    const tb = b.efforts[0].t;
    return Math.abs(ta - tb) <= ta * 0.15; // même durée d'effort (4 min vs 3 min = non comparable en distance)
  }
  if (a.kind === "footing" || a.kind === "long") return a.where === b.where;
  return a.efforts.length > 0 && b.efforts.length > 0;
}

export interface Comparison {
  previousDate: string;
  lines: string[];
}

/** Comparaison avec la dernière séance comparable (avant celle-ci). */
export function compare(current: { r: RunLike; a: Analysis }, history: { r: RunLike; a: Analysis }[]): Comparison | null {
  const prev = history.find((h) => h.r.startDate < current.r.startDate && comparable(current.a, h.a));
  if (!prev) return null;
  const c = current.a;
  const p = prev.a;
  const lines: string[] = [];
  const pct = (x: number, y: number) => Math.round(((x - y) / y) * 1000) / 10;
  // Marge d'erreur de la distance : ~3 % au GPS, ~5 % à l'accéléromètre (mode intérieur).
  const noise = c.where === "intérieur" || p.where === "intérieur" ? 5 : 3;
  const sameMode = c.where === p.where;
  const hrDelta = c.meanHr != null && p.meanHr != null ? c.meanHr - p.meanHr : null;
  const hrTxt = hrDelta == null ? "" : Math.abs(hrDelta) <= 3 ? " à FC égale" : ` avec ${hrDelta > 0 ? "+" : ""}${hrDelta} bpm`;

  if (c.kind === "hiit" && c.meanDist != null && p.meanDist != null && c.meanSpeed != null && p.meanSpeed != null) {
    const dv = pct(c.meanSpeed, p.meanSpeed);
    const dd = c.meanDist - p.meanDist;
    lines.push(`${dd >= 0 ? "+" : ""}${dd} m par effort (${c.meanDist} contre ${p.meanDist} m), soit ${dv >= 0 ? "+" : ""}${dv} % de vitesse${hrTxt}.`);
    if (!sameMode) lines.push(`Attention : séance ${c.where} contre ${p.where} la dernière fois, la distance n'est pas mesurée pareil.`);
    if (Math.abs(dv) < noise) lines.push(`C'est dans la marge d'erreur de la mesure (±${noise} %) : niveau stable.`);
    else if (dv > 0 && (hrDelta == null || hrDelta <= 3)) lines.push("Plus vite sans plus de FC : progrès réel.");
    else if (dv > 0) lines.push("Plus vite, mais avec une FC plus haute : tu as surtout poussé plus fort.");
    else if (hrDelta != null && hrDelta < -3) lines.push("Plus lent mais aussi moins haut en FC : intensité plus basse que la dernière fois.");
    else lines.push("Plus lent à FC égale ou plus haute : fatigue, chaleur ou mauvais jour. À surveiller si ça se répète.");
  } else if ((c.kind === "footing" || c.kind === "long") && c.meanSpeed != null && p.meanSpeed != null) {
    const dv = pct(c.meanSpeed, p.meanSpeed);
    lines.push(`${c.meanSpeed} km/h contre ${p.meanSpeed} km/h (${dv >= 0 ? "+" : ""}${dv} %)${hrTxt}.`);
    if (c.mPerBeat != null && p.mPerBeat != null) {
      const de = pct(c.mPerBeat, p.mPerBeat);
      lines.push(
        `Efficacité ${c.mPerBeat} m par battement contre ${p.mPerBeat} (${de >= 0 ? "+" : ""}${de} %) : ${Math.abs(de) < noise ? "stable, dans la marge d'erreur" : de > 0 ? "plus de distance par battement, le moteur progresse" : "moins de distance par battement (fatigue, chaleur ou parcours)"}.`,
      );
    }
  } else if ((c.kind === "intermittent" || c.kind === "rsa") && c.meanHr != null && p.meanHr != null) {
    lines.push(`FC moyenne des séries ${c.meanHr} bpm contre ${p.meanHr} (${hrDelta! >= 0 ? "+" : ""}${hrDelta} bpm).`);
    if (c.meanDist != null && p.meanDist != null) lines.push(`Distance par série ${c.meanDist} m contre ${p.meanDist} m.`);
    lines.push("Les séries changent de format d'une semaine à l'autre : compare surtout la FC à format égal.");
  } else return null;
  return { previousDate: prev.r.startDate.slice(0, 10), lines };
}

/** Texte compact pour le coach IA. */
export function describe(r: RunLike, a: Analysis, cmp: Comparison | null): string {
  const parts = [`type ${KIND_LABEL[a.kind]} (${a.source}), ${a.where}`];
  if (a.efforts.length)
    parts.push(
      `${a.effortLabel.toLowerCase()}s : ${a.efforts.map((e) => `${e.d} m/${Math.round(e.t / 60 * 10) / 10} min ${e.v} km/h FC ${e.hr ?? "?"}/${e.mx ?? "?"}`).join(" | ")}`,
    );
  if (a.fade != null) parts.push(`écart vitesse 1er→dernier ${a.fade} %`);
  if (a.mPerBeat != null) parts.push(`${a.mPerBeat} m/battement`);
  parts.push(...a.notes);
  if (cmp) parts.push(`vs ${cmp.previousDate} : ${cmp.lines.join(" ")}`);
  return parts.join(" ; ");
}

export interface ProgressPoint {
  date: string;
  value: number;
  hr: number | null;
  info: string;
}

/** Séries de progression par type de séance. */
export function progressSeries(items: { r: RunLike; a: Analysis }[]) {
  const asc = [...items].sort((x, y) => x.r.startDate.localeCompare(y.r.startDate));
  const hiit: ProgressPoint[] = asc
    .filter((x) => x.a.kind === "hiit" && x.a.meanSpeed != null)
    .map((x) => ({
      date: x.r.startDate.slice(0, 10),
      value: x.a.meanSpeed!,
      hr: x.a.meanHr,
      info: `${x.a.efforts.length} × ${Math.round(x.a.efforts[0].t / 60)} min, ${x.a.meanDist} m/effort`,
    }));
  // Plat et vallonné séparés : une côte fait baisser la vitesse sans que la forme change.
  const footingOf = (where: Analysis["where"]) => asc
    .filter((x) => (x.a.kind === "footing" || x.a.kind === "long") && x.a.where === where && x.a.mPerBeat != null && x.r.movingTime >= 1500)
    .map((x) => ({
      date: x.r.startDate.slice(0, 10),
      value: x.a.mPerBeat!,
      hr: x.a.meanHr,
      info: `${x.a.meanSpeed} km/h, FC ${x.a.meanHr}${where === "vallonné" ? `, ${x.a.elevPerKm} m de montée/km` : ""}`,
    }));
  const footingFlat = footingOf("plat");
  const footingHilly = footingOf("vallonné");
  const footingIndoor = footingOf("intérieur");
  const inter: ProgressPoint[] = asc
    .filter((x) => (x.a.kind === "intermittent" || x.a.kind === "rsa") && x.a.meanHr != null)
    .map((x) => ({ date: x.r.startDate.slice(0, 10), value: x.a.meanHr!, hr: x.a.meanHr, info: `${KIND_LABEL[x.a.kind]}, ${x.a.efforts.length} série(s)` }));
  return { hiit, footingFlat, footingHilly, footingIndoor, inter };
}
