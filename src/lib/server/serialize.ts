import path from "node:path";
import type { batches, tracks } from "@/db/schema";
import type { DaypartId, StyleId, ZoneId } from "@/lib/catalog";
import type { BatchDTO, BatchStats, BatchStatus, TrackDTO, TrackStatus } from "@/lib/types";

export type TrackRow = typeof tracks.$inferSelect;
export type BatchRow = typeof batches.$inferSelect;

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function toTrackDTO(r: TrackRow, batchNumber: number): TrackDTO {
  return {
    id: r.id,
    number: r.number,
    code: r.code,
    batchId: r.batchId,
    batchNumber,
    title: r.title,
    status: r.status as TrackStatus,
    rating: r.rating,
    defectReason: r.defectReason,
    style: r.style as StyleId,
    zone: r.zone as ZoneId,
    daypart: r.daypart as DaypartId,
    subgenre: r.subgenre,
    bpm: r.bpm,
    keyName: r.keyName,
    lead: r.lead,
    drums: r.drums,
    bass: r.bass,
    vocal: r.vocal,
    energy: r.energy,
    prompt: r.prompt,
    promptLevel: r.promptLevel,
    hasFile: !!r.filePath,
    filePath: r.filePath,
    fileName: r.filePath ? path.basename(r.filePath) : null,
    fileFormat: r.fileFormat,
    fileSize: r.fileSize,
    durationSec: r.durationSec,
    clipId: r.clipId,
    attempts: r.attempts,
    error: r.error,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    generatedAt: iso(r.generatedAt),
    reviewedAt: iso(r.reviewedAt),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function emptyStats(): BatchStats {
  return {
    total: 0, queued: 0, generating: 0, review: 0, approved: 0, defect: 0, failed: 0,
    withAudio: 0, durationActualSec: 0, durationEstimatedSec: 0, approvedDurationSec: 0,
  };
}

export function toBatchDTO(r: BatchRow, stats: BatchStats): BatchDTO {
  return {
    id: r.id,
    number: r.number,
    name: r.name,
    dirPath: r.dirPath,
    status: r.status as BatchStatus,
    count: r.count,
    engine: r.engine,
    params: r.params,
    creditsBefore: r.creditsBefore,
    creditsAfter: r.creditsAfter,
    createdAt: r.createdAt.toISOString(),
    startedAt: iso(r.startedAt),
    finishedAt: iso(r.finishedAt),
    stats,
  };
}
