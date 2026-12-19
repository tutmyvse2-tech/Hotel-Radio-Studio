/**
 * Файловые операции генерации: имена, перенос, чтение длительности WAV
 * и защита рекурсивного удаления от выхода за пределы каталога партии.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  audioDuration,
  batchDirName,
  ensureDir,
  moveFile,
  safeRmDir,
  safeUnlink,
  trackBaseName,
} from "../src/lib/server/files.js";
import { synthDemoWav } from "../src/lib/server/demo-audio.js";

const tmp = (prefix = "files-") => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

/* ---------- имена ---------- */

test("trackBaseName: код, стиль, зона, время и слаг названия", () => {
  const name = trackBaseName({
    code: "LF-0007",
    style: "lounge",
    zone: "lobby",
    daypart: "evening",
    title: "Velvet Hour",
  });
  assert.equal(name, "LF-0007__lounge__lobby__evening__velvet-hour");
});

test("trackBaseName: спецсимволы и регистр приводятся к безопасному виду", () => {
  const name = trackBaseName({
    code: "LF-0042",
    style: "indie",
    zone: "bar",
    daypart: "night",
    title: "Salt & Pepper / Take 2!",
  });
  assert.equal(name, "LF-0042__indie__bar__night__salt-and-pepper-take-2");
  assert.ok(!/[\\/:*?"<>|]/.test(name), "в имени не должно быть символов, запрещённых в Windows");
});

test("batchDirName: номер и дата форматируются по шаблону каталога партии", () => {
  const name = batchDirName(7, new Date(2026, 4, 12, 14, 30));
  assert.equal(name, "B007_2026-05-12_1430");
  assert.equal(batchDirName(12, new Date(2026, 0, 3, 9, 5), "night"), "B012_2026-01-03_0905_night");
});

/* ---------- перенос ---------- */

test("moveFile: переносит файл и создаёт недостающие каталоги", () => {
  const dir = tmp();
  try {
    const src = path.join(dir, "src.wav");
    fs.writeFileSync(src, "audio");
    const dest = path.join(dir, "nested", "deeper", "dst.wav");
    moveFile(src, dest);
    assert.equal(fs.existsSync(src), false, "источник должен исчезнуть");
    assert.equal(fs.readFileSync(dest, "utf8"), "audio");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ensureDir: повторный вызов не падает", () => {
  const dir = tmp();
  try {
    const target = path.join(dir, "a", "b");
    ensureDir(target);
    ensureDir(target);
    assert.equal(fs.statSync(target).isDirectory(), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("safeUnlink: отсутствующий файл не приводит к исключению", () => {
  assert.doesNotThrow(() => safeUnlink(path.join(os.tmpdir(), "нет-такого-файла.wav")));
  assert.doesNotThrow(() => safeUnlink(null));
  assert.doesNotThrow(() => safeUnlink(undefined));
});

/* ---------- удаление с ограничителем ---------- */

test("safeRmDir: удаляет каталог внутри разрешённого корня", () => {
  const root = tmp("root-");
  try {
    const inner = path.join(root, ".tmp", "LF-0001");
    fs.mkdirSync(inner, { recursive: true });
    fs.writeFileSync(path.join(inner, "take.wav"), "x");
    safeRmDir(inner, root);
    assert.equal(fs.existsSync(inner), false);
    assert.equal(fs.existsSync(root), true, "корень должен остаться");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("safeRmDir: отказывается удалять что-либо вне корня", () => {
  const root = tmp("root-");
  const outside = tmp("outside-");
  try {
    const victim = path.join(outside, "нужное");
    fs.mkdirSync(victim);
    fs.writeFileSync(path.join(victim, "keep.txt"), "не удалять");

    safeRmDir(victim, root);
    safeRmDir(outside, root);
    safeRmDir(path.join(root, "..", path.basename(outside)), root);

    assert.equal(fs.existsSync(path.join(victim, "keep.txt")), true, "файл вне корня не должен пострадать");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test("safeRmDir: сам корень не удаляется", () => {
  const root = tmp("root-");
  try {
    fs.writeFileSync(path.join(root, "batch.json"), "{}");
    safeRmDir(root, root);
    assert.equal(fs.existsSync(path.join(root, "batch.json")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("safeRmDir: без ограничителя работает как раньше (обратная совместимость)", () => {
  const dir = tmp("plain-");
  const inner = path.join(dir, "x");
  fs.mkdirSync(inner);
  safeRmDir(inner);
  assert.equal(fs.existsSync(inner), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

/* ---------- длительность ---------- */

test("audioDuration: читает длительность синтезированного WAV", () => {
  const dir = tmp();
  try {
    const { buffer, durationSec } = synthDemoWav({
      seed: 4242,
      bpm: 92,
      keyName: "F dorian",
      hasKick: true,
      hasPercussion: true,
      style: "lounge",
    });
    const file = path.join(dir, "demo.wav");
    fs.writeFileSync(file, buffer);
    const read = audioDuration(file);
    assert.equal(typeof read, "number");
    assert.ok(Math.abs((read as number) - durationSec) < 0.5, `ожидалось ~${durationSec}, получено ${read}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("audioDuration: не-WAV и отсутствующий файл дают null, а не исключение", () => {
  const dir = tmp();
  try {
    const bogus = path.join(dir, "bogus.wav");
    fs.writeFileSync(bogus, "RIFF-not-really");
    assert.equal(audioDuration(bogus), null);
    assert.equal(audioDuration(path.join(dir, "нет.wav")), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
