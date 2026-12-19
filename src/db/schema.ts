import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Единственная строка (id = 1) с настройками приложения. */
export const appSettings = pgTable("app_settings", {
  id: integer("id").primaryKey(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Партия генерации (10 / 20 / 30 … композиций) — отдельный каталог на диске. */
export const batches = pgTable("batches", {
  id: serial("id").primaryKey(),
  number: integer("number").notNull().unique(),
  name: text("name").notNull(),
  dirPath: text("dir_path").notNull(),
  /** running | paused | done */
  status: text("status").notNull().default("running"),
  count: integer("count").notNull(),
  params: jsonb("params").$type<Record<string, unknown>>().notNull().default({}),
  /** fmusic | demo */
  engine: text("engine").notNull().default("demo"),
  creditsBefore: doublePrecision("credits_before"),
  creditsAfter: doublePrecision("credits_after"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** Композиция. Набор признаков (style/zone/daypart/…) однозначно определяет её назначение в эфире. */
export const tracks = pgTable(
  "tracks",
  {
    id: serial("id").primaryKey(),
    number: integer("number").notNull().unique(),
    code: text("code").notNull().unique(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    /** queued | generating | review | approved | defect | failed */
    status: text("status").notNull().default("queued"),
    rating: integer("rating"),
    defectReason: text("defect_reason"),

    style: text("style").notNull(),
    zone: text("zone").notNull(),
    daypart: text("daypart").notNull(),
    subgenre: text("subgenre").notNull(),
    bpm: integer("bpm").notNull(),
    keyName: text("key_name").notNull(),
    lead: text("lead").notNull(),
    drums: text("drums").notNull(),
    bass: text("bass").notNull(),
    vocal: boolean("vocal").notNull().default(false),
    energy: integer("energy").notNull().default(3),

    spec: jsonb("spec").$type<Record<string, unknown>>().notNull().default({}),
    prompt: text("prompt").notNull(),
    promptLevel: integer("prompt_level").notNull().default(0),

    filePath: text("file_path"),
    fileFormat: text("file_format"),
    fileSize: bigint("file_size", { mode: "number" }),
    durationSec: doublePrecision("duration_sec"),
    clipId: text("clip_id"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    notes: text("notes"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    generatedAt: timestamp("generated_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("tracks_batch_idx").on(t.batchId),
    index("tracks_status_idx").on(t.status),
    index("tracks_style_idx").on(t.style),
  ],
);
