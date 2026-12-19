/**
 * Файлы-спутники на диске: <код>__…meta.json у каждой композиции и batch.json / prompts.txt / prompts.csv
 * в каталоге партии. По ним (и по имени файла) можно восстановить стиль, зону и время трека без БД.
 */
import fs from "node:fs";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, tracks } from "@/db/schema";
import {
  bassRu, daypartRu, drumsRu, leadRu, styleRu, subgenreRu, zoneRu,
} from "@/lib/catalog";
import { fmtClock, fmtDuration } from "@/lib/format";
import type { TrackRow } from "./serialize";

export function metaPathFor(filePath: string): string {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath));
  return path.join(dir, `${base}.meta.json`);
}

export function trackMeta(r: TrackRow, batchNumber: number) {
  return {
    schema: "hotel-radio/1",
    code: r.code,
    title: r.title,
    status: r.status,
    rating: r.rating,
    defectReason: r.defectReason,
    features: {
      style: r.style,
      zone: r.zone,
      daypart: r.daypart,
      slot: `${r.zone}/${r.daypart}`,
      subgenre: r.subgenre,
      bpm: r.bpm,
      key: r.keyName,
      lead: r.lead,
      drums: r.drums,
      bass: r.bass,
      vocal: r.vocal,
      energy: r.energy,
    },
    labels: {
      style: styleRu(r.style),
      zone: zoneRu(r.zone),
      daypart: daypartRu(r.daypart),
      subgenre: subgenreRu(r.subgenre),
      lead: leadRu(r.lead),
      drums: drumsRu(r.drums),
      bass: bassRu(r.bass),
    },
    prompt: r.prompt,
    promptLevel: r.promptLevel,
    file: r.filePath ? path.basename(r.filePath) : null,
    durationSec: r.durationSec,
    clipId: r.clipId,
    batch: batchNumber,
    createdAt: r.createdAt.toISOString(),
    generatedAt: r.generatedAt ? r.generatedAt.toISOString() : null,
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  };
}

export function writeTrackMeta(r: TrackRow, batchNumber: number): void {
  if (!r.filePath) return;
  try {
    fs.writeFileSync(metaPathFor(r.filePath), JSON.stringify(trackMeta(r, batchNumber), null, 2), "utf8");
  } catch {
    /* каталог мог быть удалён — не критично */
  }
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function writeBatchFiles(batchId: number): Promise<void> {
  try {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    if (!b) return;
    const rows = await db.select().from(tracks).where(eq(tracks.batchId, batchId)).orderBy(asc(tracks.number));
    fs.mkdirSync(b.dirPath, { recursive: true });

    const total = rows.reduce((a, r) => a + (r.durationSec ?? 0), 0);
    fs.writeFileSync(
      path.join(b.dirPath, "batch.json"),
      JSON.stringify(
        {
          schema: "hotel-radio-batch/1",
          number: b.number,
          name: b.name,
          createdAt: b.createdAt.toISOString(),
          engine: b.engine,
          params: b.params,
          totalDurationSec: total,
          tracks: rows.map((r) => trackMeta(r, b.number)),
        },
        null,
        2,
      ),
      "utf8",
    );

    const txt = rows
      .map((r) =>
        [
          `${r.code} — ${r.title}`,
          `Зона / слот: ${zoneRu(r.zone)} · ${daypartRu(r.daypart)} | Стиль: ${styleRu(r.style)} / ${subgenreRu(r.subgenre)} | ${r.bpm} BPM · ${r.keyName} | Ведущий: ${leadRu(r.lead)} | Вокал: ${r.vocal ? "да" : "нет"}`,
          `Статус: ${r.status}${r.rating ? ` (${r.rating}/5)` : ""}${r.durationSec ? ` | ${fmtDuration(r.durationSec)}` : ""}`,
          "PROMPT:",
          r.prompt,
          "",
        ].join("\n"),
      )
      .join("\n");
    fs.writeFileSync(
      path.join(b.dirPath, "prompts.txt"),
      `Партия ${b.number} · ${rows.length} композиций · объём эфира ${fmtClock(total)}\n\n${txt}`,
      "utf8",
    );

    const head = ["code", "title", "status", "rating", "style", "zone", "daypart", "subgenre", "bpm", "key", "lead", "drums", "bass", "vocal", "energy", "duration_sec", "file", "prompt"];
    const lines = rows.map((r) =>
      [r.code, r.title, r.status, r.rating, r.style, r.zone, r.daypart, r.subgenre, r.bpm, r.keyName, r.lead, r.drums, r.bass, r.vocal ? 1 : 0, r.energy, r.durationSec?.toFixed(1), r.filePath ? path.basename(r.filePath) : "", r.prompt]
        .map(csvCell)
        .join(";"),
    );
    fs.writeFileSync(path.join(b.dirPath, "prompts.csv"), `\uFEFF${head.join(";")}\n${lines.join("\n")}\n`, "utf8");
  } catch {
    /* запись манифеста не должна ломать основной поток */
  }
}
