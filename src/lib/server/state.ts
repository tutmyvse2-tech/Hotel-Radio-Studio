import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/ensure";
import { batches, tracks } from "@/db/schema";
import type { StateDTO, Totals, BatchStats } from "@/lib/types";
import { getEngine } from "./fmusic";
import { activeCount, kick } from "./runner";
import { emptyStats, toBatchDTO, toTrackDTO, type TrackRow } from "./serialize";
import { getSettings } from "./settings";

export async function computeState(): Promise<StateDTO> {
  const settings = await getSettings();
  const engine = await getEngine(settings);
  const [batchRows, rows] = await Promise.all([
    db.select().from(batches).orderBy(desc(batches.number)),
    db
      .select({
        id: tracks.id,
        number: tracks.number,
        batchId: tracks.batchId,
        status: tracks.status,
        style: tracks.style,
        zone: tracks.zone,
        daypart: tracks.daypart,
        durationSec: tracks.durationSec,
      })
      .from(tracks),
  ]);

  const totals: Totals = {
    total: rows.length,
    queued: 0, generating: 0, review: 0, approved: 0, defect: 0, failed: 0,
    approvedDurationSec: 0,
    allDurationSec: 0,
    avgDurationSec: null,
    byStyle: {},
    cells: {},
    nextNumber: 1,
    creditsSpent: 0,
    creditsTracks: 0,
  };

  const perBatch = new Map<number, BatchStats & { pending: number }>();
  let durSum = 0;
  let durN = 0;

  for (const r of rows) {
    const s = totals as unknown as Record<string, number>;
    if (r.status in s) s[r.status] += 1;
    totals.nextNumber = Math.max(totals.nextNumber, r.number + 1);

    let b = perBatch.get(r.batchId);
    if (!b) {
      b = { ...emptyStats(), pending: 0 };
      perBatch.set(r.batchId, b);
    }
    b.total++;
    (b as unknown as Record<string, number>)[r.status] += 1;
    if (r.durationSec) {
      b.withAudio++;
      b.durationActualSec += r.durationSec;
      durSum += r.durationSec;
      durN++;
      totals.allDurationSec += r.durationSec;
      if (r.status === "approved") {
        b.approvedDurationSec += r.durationSec;
        totals.approvedDurationSec += r.durationSec;
      }
    }
    if (r.status === "queued" || r.status === "generating" || r.status === "failed") b.pending++;

    const st = (totals.byStyle[r.style] ??= { total: 0, approved: 0, durationSec: 0 });
    if (r.status !== "defect" && r.status !== "failed") {
      st.total++;
      const cell = (totals.cells[`${r.zone}|${r.daypart}`] ??= { all: 0, approved: 0 });
      cell.all++;
      if (r.status === "approved") {
        st.approved++;
        st.durationSec += r.durationSec ?? 0;
        cell.approved++;
      }
    }
  }
  totals.avgDurationSec = durN ? durSum / durN : null;

  const batchDtos = batchRows.map((b) => {
    const s = perBatch.get(b.id) ?? { ...emptyStats(), pending: 0 };
    const avg = s.withAudio ? s.durationActualSec / s.withAudio : (totals.avgDurationSec ?? settings.expectedDurationSec);
    const stats: BatchStats = {
      total: s.total, queued: s.queued, generating: s.generating, review: s.review, approved: s.approved,
      defect: s.defect, failed: s.failed, withAudio: s.withAudio,
      durationActualSec: s.durationActualSec,
      durationEstimatedSec: s.durationActualSec + s.pending * avg,
      approvedDurationSec: s.approvedDurationSec,
    };
    if (b.status === "done" && b.creditsBefore != null && b.creditsAfter != null && b.creditsBefore >= b.creditsAfter) {
      totals.creditsSpent += b.creditsBefore - b.creditsAfter;
      totals.creditsTracks += b.count;
    }
    return toBatchDTO(b, stats);
  });

  const runningPending = batchDtos.some((b) => b.status === "running" && b.stats.queued + b.stats.generating > 0);
  if (runningPending) kick();

  return {
    settings,
    engine,
    batches: batchDtos,
    totals,
    active: runningPending || activeCount() > 0,
    serverTime: new Date().toISOString(),
  };
}

export async function listTracks(filter: { batchId?: number; status?: string[] }) {
  await ensureSchema();
  const bs = await db.select({ id: batches.id, number: batches.number }).from(batches);
  const numbers = new Map(bs.map((b) => [b.id, b.number]));
  const conds = [];
  if (filter.batchId != null) conds.push(eq(tracks.batchId, filter.batchId));
  if (filter.status?.length) conds.push(inArray(tracks.status, filter.status));
  const rows: TrackRow[] = await db
    .select()
    .from(tracks)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(tracks.number));
  return rows.map((r) => toTrackDTO(r, numbers.get(r.batchId) ?? 0));
}
