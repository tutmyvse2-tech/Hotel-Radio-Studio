/**
 * Подготовка окружения для тестов с настоящей базой.
 *
 * Импортируется первым, до модулей приложения, потому что `src/db/index.ts`
 * читает DATABASE_URL в момент загрузки. Без TEST_DATABASE_URL подставляется
 * заведомо нерабочий адрес: тесты в этом случае пропускаются, а не падают.
 */
const TEST_URL = process.env.TEST_DATABASE_URL?.trim();

export const hasTestDb = Boolean(TEST_URL);

export const skipReason = hasTestDb
  ? false
  : "TEST_DATABASE_URL не задан — тесты с базой пропущены (см. docs/runbook.md)";

process.env.DATABASE_URL = TEST_URL && TEST_URL.length > 0 ? TEST_URL : "postgresql://skip:skip@127.0.0.1:1/skip";
