/**
 * Политика повторов генерации: что повторяем, сколько раз и с какой паузой.
 * Проверяется без fmusic и без сна в реальном времени — sleep подставляется.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { retryDelayMs, shouldRetry, withRetries, type Attemptable } from "../src/lib/server/retry.js";

const res = (over: Partial<Attemptable> = {}): Attemptable => ({ ok: false, retryable: false, ...over });

/** sleep-заглушка, запоминающая паузы — тесты не ждут ни секунды. */
function recorder() {
  const delays: number[] = [];
  return { delays, sleep: async (ms: number) => void delays.push(ms) };
}

/* ---------- правила ---------- */

test("успех не повторяется", () => {
  assert.equal(shouldRetry(res({ ok: true }), 0, 3), false);
});

test("невременная ошибка не повторяется", () => {
  assert.equal(shouldRetry(res({ retryable: false }), 0, 3), false);
});

test("временная ошибка повторяется, пока не исчерпан лимит", () => {
  assert.equal(shouldRetry(res({ retryable: true }), 0, 2), true);
  assert.equal(shouldRetry(res({ retryable: true }), 1, 2), true);
  assert.equal(shouldRetry(res({ retryable: true }), 2, 2), false);
});

test("нулевой и отрицательный лимит означают «без повторов»", () => {
  assert.equal(shouldRetry(res({ retryable: true }), 0, 0), false);
  assert.equal(shouldRetry(res({ retryable: true }), 0, -5), false);
});

test("пауза растёт линейно: 6, 12, 18 секунд", () => {
  assert.deepEqual([0, 1, 2].map(retryDelayMs), [6000, 12000, 18000]);
});

/* ---------- цикл ---------- */

test("успех с первого раза: одна попытка, пауз нет", async () => {
  const rec = recorder();
  let calls = 0;
  const { result, attempts } = await withRetries(async () => {
    calls++;
    return { ok: true, retryable: false, tag: "first" };
  }, 3, rec.sleep);
  assert.equal(result.tag, "first");
  assert.equal(attempts, 1);
  assert.equal(calls, 1);
  assert.deepEqual(rec.delays, []);
});

test("временная ошибка: повторяет и возвращает успешный результат", async () => {
  const rec = recorder();
  const seen: number[] = [];
  const { result, attempts } = await withRetries(async (n) => {
    seen.push(n);
    return n < 2 ? { ok: false, retryable: true, tag: "fail" } : { ok: true, retryable: false, tag: "ok" };
  }, 5, rec.sleep);
  assert.equal(result.tag, "ok");
  assert.equal(attempts, 3);
  assert.deepEqual(seen, [0, 1, 2]);
  assert.deepEqual(rec.delays, [6000, 12000]);
});

test("исчерпание лимита: возвращает последнюю ошибку, а не бросает", async () => {
  const rec = recorder();
  let calls = 0;
  const { result, attempts } = await withRetries(async () => {
    calls++;
    return { ok: false, retryable: true, message: `попытка ${calls}` };
  }, 2, rec.sleep);
  assert.equal(attempts, 3);
  assert.equal(result.message, "попытка 3");
  assert.equal(rec.delays.length, 2);
});

test("фатальная ошибка (кредиты, вход, блокировка) не повторяется", async () => {
  const rec = recorder();
  let calls = 0;
  const { attempts } = await withRetries(async () => {
    calls++;
    return { ok: false, retryable: false, fatal: "credits" as const };
  }, 5, rec.sleep);
  assert.equal(calls, 1);
  assert.equal(attempts, 1);
  assert.deepEqual(rec.delays, []);
});

test("исключение внутри попытки пробрасывается наружу, а не глотается", async () => {
  await assert.rejects(
    () => withRetries(async () => {
      throw new Error("spawn EACCES");
    }, 3, async () => undefined),
    /spawn EACCES/,
  );
});

test("номер попытки передаётся в исполнителя — его можно логировать", async () => {
  const nums: number[] = [];
  await withRetries(async (n) => {
    nums.push(n);
    return { ok: n >= 1, retryable: true };
  }, 3, async () => undefined);
  assert.deepEqual(nums, [0, 1]);
});
