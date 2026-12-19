/**
 * Политика повторов генерации.
 *
 * Вынесено из runner.ts отдельным модулем, чтобы правила «что повторяем и сколько ждём»
 * проверялись тестами без базы данных, файловой системы и настоящего fmusic.
 */

/** Минимум, который нужно знать о результате попытки, чтобы решить про повтор. */
export interface Attemptable {
  ok: boolean;
  /** Ошибка временная (таймаут, пустой ответ модели) — имеет смысл повторить. */
  retryable: boolean;
}

/** Пауза перед повтором: 6 с, 12 с, 18 с… намеренно растёт, чтобы не долбить сервис. */
export function retryDelayMs(attempt: number): number {
  return 6000 * (attempt + 1);
}

/**
 * Нужен ли ещё один заход.
 * @param res результат последней попытки
 * @param attemptsMade сколько повторов уже сделано (0 — была только первая попытка)
 * @param maxRetries лимит повторов из настроек; отрицательные значения трактуются как 0
 */
export function shouldRetry(res: Attemptable, attemptsMade: number, maxRetries: number): boolean {
  if (res.ok || !res.retryable) return false;
  return attemptsMade < Math.max(0, Math.floor(maxRetries));
}

export type Sleep = (ms: number) => Promise<void>;

export const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Выполняет попытку, повторяя только ошибки с `retryable`.
 * Возвращает последний результат и число сделанных попыток (включая первую).
 */
export async function withRetries<T extends Attemptable>(
  run: (attempt: number) => Promise<T>,
  maxRetries: number,
  sleep: Sleep = realSleep,
): Promise<{ result: T; attempts: number }> {
  let result = await run(0);
  let attemptsMade = 0;
  while (shouldRetry(result, attemptsMade, maxRetries)) {
    attemptsMade++;
    await sleep(retryDelayMs(attemptsMade - 1));
    result = await run(attemptsMade);
  }
  return { result, attempts: attemptsMade + 1 };
}
