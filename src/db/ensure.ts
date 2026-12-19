import { pool } from "./index";

/**
 * Идемпотентное создание таблиц (то же, что даёт `drizzle-kit push`).
 * Позволяет запустить приложение на чистой базе без ручных миграций.
 */
const SQL = `
CREATE TABLE IF NOT EXISTS "app_settings" (
  "id" integer PRIMARY KEY NOT NULL,
  "data" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "batches" (
  "id" serial PRIMARY KEY NOT NULL,
  "number" integer NOT NULL,
  "name" text NOT NULL,
  "dir_path" text NOT NULL,
  "status" text DEFAULT 'running' NOT NULL,
  "count" integer NOT NULL,
  "params" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "engine" text DEFAULT 'demo' NOT NULL,
  "credits_before" double precision,
  "credits_after" double precision,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  CONSTRAINT "batches_number_unique" UNIQUE("number")
);

CREATE TABLE IF NOT EXISTS "tracks" (
  "id" serial PRIMARY KEY NOT NULL,
  "number" integer NOT NULL,
  "code" text NOT NULL,
  "batch_id" integer NOT NULL,
  "title" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "rating" integer,
  "defect_reason" text,
  "style" text NOT NULL,
  "zone" text NOT NULL,
  "daypart" text NOT NULL,
  "subgenre" text NOT NULL,
  "bpm" integer NOT NULL,
  "key_name" text NOT NULL,
  "lead" text NOT NULL,
  "drums" text NOT NULL,
  "bass" text NOT NULL,
  "vocal" boolean DEFAULT false NOT NULL,
  "energy" integer DEFAULT 3 NOT NULL,
  "spec" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "prompt" text NOT NULL,
  "prompt_level" integer DEFAULT 0 NOT NULL,
  "file_path" text,
  "file_format" text,
  "file_size" bigint,
  "duration_sec" double precision,
  "clip_id" text,
  "attempts" integer DEFAULT 0 NOT NULL,
  "error" text,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "generated_at" timestamp with time zone,
  "reviewed_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tracks_number_unique" UNIQUE("number"),
  CONSTRAINT "tracks_code_unique" UNIQUE("code"),
  CONSTRAINT "tracks_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action
);

CREATE INDEX IF NOT EXISTS "tracks_batch_idx" ON "tracks" USING btree ("batch_id");
CREATE INDEX IF NOT EXISTS "tracks_status_idx" ON "tracks" USING btree ("status");
CREATE INDEX IF NOT EXISTS "tracks_style_idx" ON "tracks" USING btree ("style");
`;

const g = globalThis as typeof globalThis & { __hrSchema?: Promise<void> };

export function ensureSchema(): Promise<void> {
  if (!g.__hrSchema) {
    g.__hrSchema = (async () => {
      const client = await pool.connect();
      try {
        await client.query("SELECT pg_advisory_lock(727001)");
        await client.query(SQL);
      } finally {
        try {
          await client.query("SELECT pg_advisory_unlock(727001)");
        } finally {
          client.release();
        }
      }
    })().catch((e) => {
      g.__hrSchema = undefined; // повторим при следующем обращении
      throw e;
    });
  }
  return g.__hrSchema;
}
