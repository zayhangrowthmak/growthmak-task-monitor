// Client logos. Uploaded logos (Settings → Client logos, stored in the database) win; otherwise the
// built-in files in public/logos are matched to the client name from Zoho Projects; otherwise the
// client shows its initials.
import { prisma } from "./db";

const BUILT_IN: [RegExp, string][] = [
  [/hydrosox/i, "hydrosox"],
  [/eurofins/i, "eurofins"],
  [/moori/i, "moori"],
  [/pickl\.?d/i, "pickld"],
  [/lash/i, "amazing-lash"],
  [/connectora/i, "connectora"],
  [/csafi|cyber\s*security association of food/i, "csafi"],
  [/kinetic/i, "kinetic"],
  [/lighting\s*souq/i, "lighting-souq"],
  [/technobriq/i, "technobriq"],
  [/fragrance/i, "fragrance-secrets"],
  [/zuve/i, "zuve"],
  [/^growthmak$/i, "growthmak"],
];

export const logoKey = (name: string) => name.trim().toLowerCase();

// Which clients have an uploaded logo, and its version. Kept on globalThis so every part of the
// server (pages, actions, the image route) sees the same list; refreshed on upload and every few minutes.
type Cache = { at: number; map: Map<string, number> };
const g = globalThis as unknown as { __gmLogos?: Cache };
const STALE_MS = 5 * 60_000;

export async function ensureLogos(force = false): Promise<void> {
  const c = g.__gmLogos;
  if (!force && c && Date.now() - c.at < STALE_MS) return;
  try {
    const rows = await prisma.clientLogo.findMany({ select: { client: true, updatedAt: true } });
    g.__gmLogos = { at: Date.now(), map: new Map(rows.map((r) => [r.client, r.updatedAt.getTime()])) };
  } catch {
    // table not migrated yet, or DB hiccup: keep built-in logos working
    g.__gmLogos = { at: Date.now(), map: c?.map ?? new Map() };
  }
}

/** URL of the client's logo, or null for initials. Call ensureLogos() earlier in the request. */
export function logoFor(name: string): string | null {
  const v = g.__gmLogos?.map.get(logoKey(name));
  if (v) return `/api/logos/${encodeURIComponent(logoKey(name))}?v=${v}`;
  const hit = BUILT_IN.find(([re]) => re.test(name));
  return hit ? `/logos/${hit[1]}.webp` : null;
}

/** Whether the logo shown comes from an upload (so it can be removed) or is built in. */
export function logoSource(name: string): "uploaded" | "built-in" | null {
  if (g.__gmLogos?.map.has(logoKey(name))) return "uploaded";
  return BUILT_IN.some(([re]) => re.test(name)) ? "built-in" : null;
}

export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const LOGO_MAX_BYTES = 1024 * 1024;
