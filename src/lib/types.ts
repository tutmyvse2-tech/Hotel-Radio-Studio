import type { DaypartId, StyleId, ZoneId } from "./catalog";

export type TrackStatus = "queued" | "generating" | "review" | "approved" | "defect" | "failed";
export type BatchStatus = "running" | "paused" | "done";

export interface AppSettings {
  rootDir: string;
  engine: "auto" | "fmusic" | "demo";
  fmusicCommand: string;
  profile: string;
  model: string;
  direct: boolean;
  format: "wav" | "m4a" | "both";
  concurrency: number;
  timeoutSec: number;
  maxRetries: number;
  targetTotal: number;
  expectedDurationSec: number;
  creditsPerTrack: number;
  creditsMonthly: number;
  defectRate: number;
  styleShares: Record<StyleId, number>;
  deleteDefectFiles: boolean;
}

export interface TrackDTO {
  id: number;
  number: number;
  code: string;
  batchId: number;
  batchNumber: number;
  title: string;
  status: TrackStatus;
  rating: number | null;
  defectReason: string | null;
  style: StyleId;
  zone: ZoneId;
  daypart: DaypartId;
  subgenre: string;
  bpm: number;
  keyName: string;
  lead: string;
  drums: string;
  bass: string;
  vocal: boolean;
  energy: number;
  prompt: string;
  promptLevel: number;
  hasFile: boolean;
  filePath: string | null;
  fileName: string | null;
  fileFormat: string | null;
  fileSize: number | null;
  durationSec: number | null;
  clipId: string | null;
  attempts: number;
  error: string | null;
  notes: string | null;
  createdAt: string;
  generatedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
}

export interface BatchStats {
  total: number;
  queued: number;
  generating: number;
  review: number;
  approved: number;
  defect: number;
  failed: number;
  withAudio: number;
  durationActualSec: number;
  durationEstimatedSec: number;
  approvedDurationSec: number;
}

export interface BatchDTO {
  id: number;
  number: number;
  name: string;
  dirPath: string;
  status: BatchStatus;
  count: number;
  engine: string;
  params: Record<string, unknown>;
  creditsBefore: number | null;
  creditsAfter: number | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  stats: BatchStats;
}

export interface EngineInfo {
  mode: "fmusic" | "demo";
  available: boolean;
  version: string | null;
  reason: string | null;
}

export interface Totals {
  total: number;
  queued: number;
  generating: number;
  review: number;
  approved: number;
  defect: number;
  failed: number;
  approvedDurationSec: number;
  allDurationSec: number;
  avgDurationSec: number | null;
  byStyle: Record<string, { total: number; approved: number; durationSec: number }>;
  cells: Record<string, { all: number; approved: number }>;
  nextNumber: number;
  creditsSpent: number;
  creditsTracks: number;
}

export interface StateDTO {
  settings: AppSettings;
  engine: EngineInfo;
  batches: BatchDTO[];
  totals: Totals;
  active: boolean;
  serverTime: string;
}

export interface FmusicAccount {
  ok: boolean;
  email?: string | null;
  tier?: string | null;
  credits?: number | null;
  error?: string | null;
}
