import fs from "node:fs";
import path from "node:path";
import { and, asc, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import {
  DAYPARTS, STYLES, ZONES, bassRu, daypartRu, drumsRu, leadRu, styleRu, subgenreRu, zoneRu,
} from "@/lib/catalog";
import { slugify } from "@/lib/format";
import { ensureDir } from "@/lib/server/files";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

type Row = typeof tracks.$inferSelect;

async function approved(minRating: number, f: { style?: string; zone?: string; daypart?: string; batchId?: number }): Promise<Row[]> {
  const conds = [eq(tracks.status, "approved"), isNotNull(tracks.filePath), gte(tracks.rating, minRating)];
  if (f.style) conds.push(eq(tracks.style, f.style));
  if (f.zone) conds.push(eq(tracks.zone, f.zone));
  if (f.daypart) conds.push(eq(tracks.daypart, f.daypart));
  if (f.batchId) conds.push(eq(tracks.batchId, f.batchId));
  return db.select().from(tracks).where(and(...conds)).orderBy(asc(tracks.number));
}

function m3u(rows: Row[], title: string): string {
  const lines = ["#EXTM3U", `#PLAYLIST:${title}`];
  for (const r of rows) {
    lines.push(`#EXTINF:${Math.round(r.durationSec ?? 0)},${r.title}`);
    lines.push(r.filePath ?? "");
  }
  return lines.join("\n") + "\n";
}

const q = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function csv(rows: Row[]): string {
  const head = ["code", "title", "rating", "style", "subgenre", "zone", "daypart", "bpm", "key", "lead", "drums", "bass", "vocal", "duration_sec", "file"];
  const lines = rows.map((r) =>
    [r.code, r.title, r.rating, styleRu(r.style), subgenreRu(r.subgenre), zoneRu(r.zone), daypartRu(r.daypart), r.bpm, r.keyName, leadRu(r.lead), drumsRu(r.drums), bassRu(r.bass), r.vocal ? "да" : "нет", r.durationSec?.toFixed(1), r.filePath]
      .map(q)
      .join(";"),
  );
  return `\uFEFF${head.join(";")}\n${lines.join("\n")}\n`;
}

/** GET /api/export?format=m3u|csv&style=&zone=&daypart=&batchId=&minRating= — скачать плейлист. */
export async function GET(req: Request) {
  try {
    const u = new URL(req.url).searchParams;
    const minRating = Math.min(5, Math.max(1, Number(u.get("minRating")) || 1));
    const f = {
      style: u.get("style") || undefined,
      zone: u.get("zone") || undefined,
      daypart: u.get("daypart") || undefined,
      batchId: u.get("batchId") ? Number(u.get("batchId")) : undefined,
    };
    const rows = await approved(minRating, f);
    const format = u.get("format") === "csv" ? "csv" : "m3u";
    const tag = [f.style, f.zone, f.daypart, f.batchId ? `batch${f.batchId}` : ""].filter(Boolean).join("_") || "all";
    const title = `Hotel Radio — ${[f.style && styleRu(f.style), f.zone && zoneRu(f.zone), f.daypart && daypartRu(f.daypart)].filter(Boolean).join(" · ") || "вся библиотека"}`;
    const body = format === "csv" ? csv(rows) : m3u(rows, title);
    return new Response(body, {
      headers: {
        "Content-Type": format === "csv" ? "text/csv; charset=utf-8" : "audio/x-mpegurl; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slugify(tag)}.${format === "csv" ? "csv" : "m3u8"}"`,
      },
    });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

/** POST /api/export { minRating } — записывает все плейлисты (стили, зоны, слоты) в <корень>/playlists. */
export async function POST(req: Request) {
  try {
    const body = await readBody<{ minRating?: number }>(req);
    const minRating = Math.min(5, Math.max(1, Number(body.minRating) || 1));
    const settings = await getSettings();
    const dir = path.join(settings.rootDir, "playlists");
    ensureDir(dir);
    const all = await approved(minRating, {});
    const written: { file: string; name: string; count: number; durationSec: number }[] = [];
    const put = (file: string, name: string, rows: Row[]) => {
      if (!rows.length) return;
      fs.writeFileSync(path.join(dir, file), m3u(rows, `Hotel Radio — ${name}`), "utf8");
      written.push({ file: path.join(dir, file), name, count: rows.length, durationSec: rows.reduce((a, r) => a + (r.durationSec ?? 0), 0) });
    };
    put("all.m3u8", "вся библиотека", all);
    for (const s of STYLES) put(`style_${s.id}.m3u8`, s.ru, all.filter((r) => r.style === s.id));
    for (const z of ZONES) put(`zone_${z.id}.m3u8`, z.ru, all.filter((r) => r.zone === z.id));
    for (const z of ZONES) {
      for (const d of DAYPARTS) {
        put(`slot_${z.id}_${d.id}.m3u8`, `${z.ru} · ${d.ru}`, all.filter((r) => r.zone === z.id && r.daypart === d.id));
      }
    }
    fs.writeFileSync(path.join(dir, "library.csv"), csv(all), "utf8");
    return json({ dir, written, total: all.length });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
