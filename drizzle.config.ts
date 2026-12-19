import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * Конфиг Drizzle Kit.
 *
 * Креды берутся из .env (DATABASE_URL). Раньше локальный
 * postgresql://postgres:postgres@… лежал прямо в репозитории — так делать не надо:
 * файл общий, а база у каждого своя, и настоящий пароль однажды попадёт в git.
 *
 * Fallback оставлен только для удобства локального старта по README.
 */
const fallback = "postgresql://postgres:postgres@127.0.0.1:5432/app_db";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL || fallback,
  },
});
