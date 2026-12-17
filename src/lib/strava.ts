import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { decoupling, edwardsTrimp, trimpFromAverage, zoneSeconds } from "./metrics";

const API = "https://www.strava.com/api/v3";

/**
 * Adresse publique de l'app. Strava n'accepte qu'un seul domaine de retour : on utilise
 * toujours le domaine de production, même si l'app est ouverte via une URL de déploiement.
 */
export function appOrigin(fallback: string): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return fallback;
}

export function authorizeUrl(origin: string): string {
  const p = new URLSearchParams({
    client_id: process.env.STRAVA_CLIENT_ID!,
    redirect_uri: `${appOrigin(origin)}/api/auth/callback`,
    response_type: "code",
    approval_prompt: "auto",
    scope: "read,activity:read_all",
  });
  return `https://www.strava.com/oauth/authorize?${p}`;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  athlete?: { id: number; firstname?: string; lastname?: string };
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://www.strava.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STRAVA_CLIENT_ID,
      client_secret: process.env.STRAVA_CLIENT_SECRET,
      ...body,
    }),
  });
  if (!res.ok) throw new Error(`Strava token ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function exchangeCode(code: string) {
  return tokenRequest({ code, grant_type: "authorization_code" });
}

/** Jeton valide pour l'athlète (rafraîchi si besoin). */
async function accessToken(): Promise<string> {
  const [a] = await db.select().from(schema.athlete).limit(1);
  if (!a?.refreshToken) throw new Error("Compte Strava non connecté.");
  if (a.accessToken && a.expiresAt && a.expiresAt > Date.now() / 1000 + 120) return a.accessToken;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: a.refreshToken });
  await db
    .update(schema.athlete)
    .set({ accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at })
    .where(eq(schema.athlete.id, a.id));
  return t.access_token;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
  if (!res.ok) throw new Error(`Strava ${path} ${res.status}`);
  return res.json();
}

interface StravaActivity {
  id: number;
  name: string;
  sport_type?: string;
  type: string;
  start_date_local: string;
  distance: number;
  moving_time: number;
  total_elevation_gain: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_speed?: number;
  average_cadence?: number;
  has_heartrate?: boolean;
  trainer?: boolean;
  laps?: { distance: number; elapsed_time: number; moving_time: number; average_heartrate?: number; max_heartrate?: number; average_speed: number; total_elevation_gain?: number }[];
}

interface Streams {
  time?: { data: number[] };
  heartrate?: { data: number[] };
  velocity_smooth?: { data: number[] };
}

const RUN_TYPES = new Set(["Run", "TrailRun", "VirtualRun"]);

/** Tours Strava réduits à l'essentiel (vitesse en km/h). */
export function compactLaps(laps: NonNullable<StravaActivity["laps"]>) {
  return laps.map((l) => ({
    d: Math.round(l.distance),
    t: l.elapsed_time,
    hr: l.average_heartrate ? Math.round(l.average_heartrate) : null,
    mx: l.max_heartrate ?? null,
    v: Math.round(l.average_speed * 36) / 10,
    elev: Math.round(l.total_elevation_gain ?? 0),
  }));
}

/** Enregistre (ou met à jour) une activité, avec les indicateurs calculés depuis les flux. */
export async function upsertActivity(a: StravaActivity, hrMax: number): Promise<boolean> {
  const type = a.sport_type ?? a.type;
  let zs: number[] | null = null;
  let dec: number | null = null;
  let trimp = trimpFromAverage(a.average_heartrate ?? null, a.moving_time, hrMax);
  if (a.has_heartrate) {
    try {
      const s = await get<Streams>(`/activities/${a.id}/streams?keys=time,heartrate,velocity_smooth&key_by_type=true`);
      if (s.time && s.heartrate) {
        zs = zoneSeconds(s.time.data, s.heartrate.data, hrMax);
        trimp = edwardsTrimp(zs);
        if (RUN_TYPES.has(type) && s.velocity_smooth) dec = decoupling(s.time.data, s.heartrate.data, s.velocity_smooth.data);
      }
    } catch {
      // flux indisponibles : on garde l'estimation par la FC moyenne
    }
  }
  // Le résumé de la liste n'a pas les tours : on lit le détail pour les courses.
  let laps: string | null = null;
  let trainer = a.trainer ?? null;
  if (RUN_TYPES.has(type)) {
    try {
      const d = a.laps ? a : await get<StravaActivity>(`/activities/${a.id}`);
      trainer = d.trainer ?? trainer;
      if (d.laps?.length) laps = JSON.stringify(compactLaps(d.laps));
    } catch {
      // détail indisponible : l'analyse se fera sans les tours
    }
  }
  const values = {
    id: a.id,
    startDate: a.start_date_local.replace("Z", ""),
    type,
    name: a.name,
    distance: a.distance,
    movingTime: a.moving_time,
    elevationGain: a.total_elevation_gain,
    avgHr: a.average_heartrate ?? null,
    maxHr: a.max_heartrate ?? null,
    avgSpeed: a.average_speed ?? null,
    avgCadence: a.average_cadence ? a.average_cadence * 2 : null, // Strava donne des foulées/min par jambe
    zoneSeconds: zs ? JSON.stringify(zs) : null,
    decoupling: dec,
    trimp: Math.round(trimp),
    laps,
    trainer,
  };
  const existing = await db.select({ id: schema.activities.id }).from(schema.activities).where(eq(schema.activities.id, a.id));
  if (existing.length) {
    await db.update(schema.activities).set(values).where(eq(schema.activities.id, a.id));
    return false;
  }
  await db.insert(schema.activities).values(values);
  return true;
}

/** Synchronise les activités depuis la dernière synchro (120 jours la première fois). */
export async function syncActivities(): Promise<number[]> {
  const [athlete] = await db.select().from(schema.athlete).limit(1);
  const after = athlete.lastSyncAt ? athlete.lastSyncAt - 3 * 86400 : Math.floor(Date.now() / 1000) - 120 * 86400;
  const created: number[] = [];
  for (let page = 1; page <= 5; page++) {
    const list = await get<StravaActivity[]>(`/athlete/activities?after=${after}&per_page=100&page=${page}`);
    for (const a of list) if (await upsertActivity(a, athlete.hrMax)) created.push(a.id);
    if (list.length < 100) break;
  }
  await db.update(schema.athlete).set({ lastSyncAt: Math.floor(Date.now() / 1000) }).where(eq(schema.athlete.id, athlete.id));
  return created;
}

/** Appelé par le webhook pour une activité précise. */
export async function syncOne(activityId: number): Promise<boolean> {
  const [athlete] = await db.select().from(schema.athlete).limit(1);
  const a = await get<StravaActivity>(`/activities/${activityId}`);
  return upsertActivity(a, athlete.hrMax);
}
