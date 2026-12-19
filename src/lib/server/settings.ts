import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/ensure";
import { appSettings } from "@/db/schema";
import { defaultStyleShares } from "@/lib/catalog";
import type { AppSettings } from "@/lib/types";

function writable(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function defaultRootDir(): string {
  if (process.env.HOTEL_RADIO_DIR) return process.env.HOTEL_RADIO_DIR;
  const candidates = [
    path.join(os.homedir(), "Music", "HotelRadio"),
    path.join(process.cwd(), "library"),
    path.join(os.tmpdir(), "hotel-radio"),
  ];
  for (const c of candidates) if (writable(c)) return c;
  return candidates[candidates.length - 1];
}

export function defaultSettings(): AppSettings {
  return {
    rootDir: defaultRootDir(),
    engine: "auto",
    fmusicCommand: "fmusic",
    profile: "",
    model: "",
    direct: true,
    format: "wav",
    concurrency: 2,
    timeoutSec: 900,
    maxRetries: 2,
    targetTotal: 2000,
    expectedDurationSec: 150,
    creditsPerTrack: 5,
    creditsMonthly: 10000,
    defectRate: 0.08,
    styleShares: defaultStyleShares(),
    deleteDefectFiles: false,
  };
}

let cache: { at: number; value: AppSettings } | null = null;

export async function getSettings(): Promise<AppSettings> {
  await ensureSchema();
  if (cache && Date.now() - cache.at < 1500) return cache.value;
  const defaults = defaultSettings();
  const rows = await db.select().from(appSettings).where(eq(appSettings.id, 1));
  const data = (rows[0]?.data ?? {}) as Partial<AppSettings>;
  const value: AppSettings = {
    ...defaults,
    ...data,
    styleShares: { ...defaults.styleShares, ...(data.styleShares ?? {}) },
  };
  cache = { at: Date.now(), value };
  return value;
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = {
    ...current,
    ...patch,
    styleShares: { ...current.styleShares, ...(patch.styleShares ?? {}) },
  };
  next.concurrency = Math.min(6, Math.max(1, Math.round(Number(next.concurrency) || 1)));
  next.timeoutSec = Math.min(3600, Math.max(60, Math.round(Number(next.timeoutSec) || 900)));
  next.maxRetries = Math.min(5, Math.max(0, Math.round(Number(next.maxRetries) || 0)));
  next.targetTotal = Math.max(1, Math.round(Number(next.targetTotal) || 2000));
  next.expectedDurationSec = Math.max(10, Math.round(Number(next.expectedDurationSec) || 150));
  next.creditsPerTrack = Math.max(0.1, Number(next.creditsPerTrack) || 5);
  next.creditsMonthly = Math.max(0, Number(next.creditsMonthly) || 0);
  next.defectRate = Math.min(0.9, Math.max(0, Number(next.defectRate) || 0));
  if (!["wav", "m4a", "both"].includes(next.format)) next.format = "wav";
  if (!["auto", "fmusic", "demo"].includes(next.engine)) next.engine = "auto";
  next.rootDir = String(next.rootDir || current.rootDir).trim();
  next.fmusicCommand = String(next.fmusicCommand || "fmusic").trim();

  await db
    .insert(appSettings)
    .values({ id: 1, data: next as unknown as Record<string, unknown> })
    .onConflictDoUpdate({
      target: appSettings.id,
      set: { data: next as unknown as Record<string, unknown>, updatedAt: new Date() },
    });
  cache = { at: Date.now(), value: next };
  return next;
}
