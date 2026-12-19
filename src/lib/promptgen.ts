/**
 * Генератор промптов для Google Flow Music (Lyria) по скилу flow-music-hotel-prompts.
 *
 * Каркас: [жанр] + [настроение] + [инструменты] + [темп/ритм] + [вокал].
 * Правила чистого звука: ударные — органика, 2–3 элемента, тихо в миксе; бас натуральный;
 * в конце — чистота, запас по уровню и короткий запрет-фраза. Слова saturation / dusty / vinyl /
 * gritty / sub-bass / 808 / punchy не используются.
 */
import {
  BASSES,
  DAYPARTS,
  DAYPART_BY_ID,
  DRUMS,
  LEADS,
  MODES,
  ROOMS,
  ROOTS,
  STYLES,
  STYLE_BY_ID,
  SUBGENRE_BY_ID,
  TEXTURES,
  ZONES,
  ZONE_BY_ID,
  type DaypartId,
  type ModeId,
  type StyleId,
  type ZoneId,
} from "./catalog";
import { makeTitle } from "./names";

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T,>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function weighted<T>(rng: Rng, items: readonly T[], weights: readonly number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** Всё, что нужно для детерминированной сборки промпта. Хранится в tracks.spec. */
export interface PromptSpec {
  style: StyleId;
  zone: ZoneId;
  daypart: DaypartId;
  subgenre: string;
  lead: string;
  drums: string;
  bass: string;
  bpm: number;
  keyName: string;
  vocal: boolean;
  room: number;
  texture: string | null;
  zoneVariant: number;
  dayVariant: number;
  tpl: number;
  /** Уровень «усиления чистоты» (0 — обычный, 1–2 — после брака). */
  level: number;
}

export interface PlannedTrack {
  title: string;
  spec: PromptSpec;
  energy: number;
  prompt: string;
}

export interface BatchParams {
  count: number;
  styles?: StyleId[];
  zones?: ZoneId[];
  dayparts?: DaypartId[];
  /** Доля вокальных треков среди стилей, где вокал допустим (0–0.5). */
  vocalShare?: number;
  allowNoDrums?: boolean;
  seed?: number;
}

export interface PlanContext {
  styleShares: Record<StyleId, number>;
  styleCounts: Record<string, number>;
  cellCounts: Record<string, number>;
  usedTitles: Set<string>;
  usedPrompts: Set<string>;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildPrompt(spec: PromptSpec): string {
  const style = STYLE_BY_ID[spec.style];
  const sub = SUBGENRE_BY_ID[spec.subgenre]?.en ?? style.en;
  const lead = LEADS[spec.lead]?.en ?? spec.lead;
  const drums = DRUMS[spec.drums] ?? DRUMS["rim-hat"];
  const bass = BASSES[spec.bass]?.en ?? "warm upright bass";
  const zone = ZONE_BY_ID[spec.zone];
  const dp = DAYPART_BY_ID[spec.daypart];
  const noDrums = !!drums.none;

  const voice = spec.vocal ? `whisper-soft minimal ${style.vocalFlavor} vocal, tucked back` : "instrumental";

  let body: string;
  if (noDrums) {
    body =
      spec.tpl % 2 === 0
        ? `${cap(lead)} over slowly breathing pads, with no drums and the gentle pulse carried by the pads, and ${bass}.`
        : `${cap(lead)} floating above warm pads, no drums, the gentle pulse carried by the pads, and ${bass}.`;
  } else {
    body =
      spec.tpl % 2 === 0
        ? `${cap(lead)} over ${drums.en}, with ${bass}.`
        : `${cap(lead)} carries the melody over ${drums.en}, with ${bass}.`;
  }

  const tempo = noDrums
    ? `Slow pulse around ${spec.bpm} BPM, key of ${spec.keyName}.`
    : `${spec.bpm} BPM, key of ${spec.keyName}.`;

  const room = ROOMS[spec.room % ROOMS.length];
  const clean = `Clean high-fidelity studio recording, open and dynamic with plenty of headroom, ${room}.`;

  const tex = spec.texture && !(spec.level >= 1 && spec.texture === "tape") ? TEXTURES[spec.texture] : null;

  const scene = zone.scenes[spec.zoneVariant % zone.scenes.length];
  const light = dp.lights[spec.dayVariant % dp.lights.length];
  const mood = `${scene}, evoking ${light}.`;

  const extras: string[] = [];
  if (spec.level >= 1) {
    extras.push(noDrums ? "Keep the whole mix gentle and even." : "Keep the whole mix gentle and even, with the drums especially quiet.");
  }
  if (spec.level >= 2) extras.push("Soft, rounded tones throughout, nothing sharp or loud.");

  const neg = noDrums
    ? "No drums, no distortion, no clipping, no heavy sub-bass."
    : "No distortion, no clipping, no harsh cymbals, no heavy sub-bass.";

  return [`${sub}, ${voice}.`, body, tempo, clean, tex, mood, ...extras, neg].filter(Boolean).join(" ");
}

/** Усиление чистоты для перегенерации после брака: убираем кик, затем ударные целиком. */
export function hardenSpec(spec: PromptSpec): PromptSpec {
  const next: PromptSpec = { ...spec, level: spec.level + 1 };
  const d = DRUMS[spec.drums];
  if (d && d.kick) next.drums = "rim-hat";
  else if (d && !d.none) next.drums = "none";
  if (next.level >= 2 && !DRUMS[next.drums]?.none) next.drums = "none";
  if (next.drums === "none" && next.bass !== "pad-low" && next.bass !== "cello-low") next.bass = "upright";
  return next;
}

export type LintIssue = { level: "error" | "warn" | "ok"; text: string };

/** Проверка промпта по правилам скила. */
export function lintPrompt(prompt: string, style?: string): LintIssue[] {
  const issues: LintIssue[] = [];
  const t = prompt.replace(/no heavy sub-bass/gi, "");
  const bad: [RegExp, string][] = [
    [/saturat/i, "«saturation» добавляет грязь — первыми хрипят ударные"],
    [/\bdusty\b/i, "«dusty» делает барабаны шершавыми"],
    [/vinyl/i, "«vinyl» добавляет треск и шум"],
    [/gritty|\bdirty\b/i, "«gritty/dirty» провоцирует искажения"],
    [/\b808\b/, "«808» — тяжёлый суб-бас, колонки захлёбываются"],
    [/punchy/i, "«punchy» усиливает атаку ударных"],
    [/\bheavy\b/i, "«heavy» тянет микс вниз и в клиппинг"],
    [/sub-?bass|deep bass/i, "суб-бас конкурирует с кик-драмом"],
  ];
  for (const [re, msg] of bad) if (re.test(t)) issues.push({ level: "error", text: msg });
  if (style !== "lofi" && /lo-?fi/i.test(t)) issues.push({ level: "warn", text: "«lo-fi» вне стиля lofi может добавить грязь" });
  if (!/no distortion, no clipping/i.test(prompt)) issues.push({ level: "error", text: "нет запрета «No distortion, no clipping…»" });
  if (!/headroom/i.test(prompt)) issues.push({ level: "warn", text: "нет «plenty of headroom»" });
  if (!/no heavy sub-bass/i.test(prompt)) issues.push({ level: "warn", text: "нет «no heavy sub-bass» в конце" });
  if (prompt.length > 1100) issues.push({ level: "warn", text: "промпт перегружен (>1100 символов)" });
  if (!issues.length) issues.push({ level: "ok", text: "промпт чистый по правилам скила" });
  return issues;
}

function energyLevel(e01: number): number {
  return clamp(Math.round(1 + e01 * 4), 1, 5);
}

function buildSpec(
  rng: Rng,
  style: StyleId,
  zone: ZoneId,
  daypart: DaypartId,
  params: BatchParams,
): { spec: PromptSpec; energy: number } {
  const S = STYLE_BY_ID[style];
  const Z = ZONE_BY_ID[zone];
  const D = DAYPART_BY_ID[daypart];

  const e01 = clamp((Z.energy + D.energy) / 2 + (rng() - 0.5) * 0.24, 0, 1);
  const bpm = Math.round(S.bpm[0] + (S.bpm[1] - S.bpm[0]) * e01);

  const allowNoDrums = params.allowNoDrums !== false;
  const noDrumsP = clamp(S.noDrumsChance + (zone === "spa" ? 0.35 : 0) + (daypart === "night" ? 0.1 : 0), 0, 0.95);
  const noDrums = allowNoDrums ? rng() < noDrumsP : false;

  const drums = noDrums ? "none" : pick(rng, S.drums);
  const lead = pick(rng, S.leads);
  const bass = pick(rng, S.basses);

  const vocalP = clamp((params.vocalShare ?? 0.1) * S.vocalMul, 0, 0.9);
  const vocal = zone !== "spa" && rng() < vocalP;

  const mode = weighted(rng, MODES, MODES.map((m) => D.modeW[m as ModeId] ?? 1));
  const keyName = `${pick(rng, ROOTS)} ${mode}`;

  let texture: string | null = null;
  if (style === "lofi" && rng() < 0.7) texture = "tape";
  else if (style === "ambient") texture = pick(rng, ["space", "shimmer"]);
  else if (style === "relax" && rng() < 0.5) texture = "breath";
  else if (rng() < 0.15) texture = "sway";

  const spec: PromptSpec = {
    style,
    zone,
    daypart,
    subgenre: pick(rng, S.subgenres).id,
    lead,
    drums,
    bass,
    bpm,
    keyName,
    vocal,
    room: Math.floor(rng() * ROOMS.length),
    texture,
    zoneVariant: Math.floor(rng() * 3),
    dayVariant: Math.floor(rng() * 3),
    tpl: Math.floor(rng() * 2),
    level: 0,
  };
  return { spec, energy: energyLevel(e01) };
}

/** Планирует партию: баланс по плану стилей, охват ячеек «зона × время», уникальные названия и промпты. */
export function planTracks(params: BatchParams, ctx: PlanContext): PlannedTrack[] {
  const seed = params.seed ?? Math.floor(Math.random() * 2 ** 31);
  const rng = mulberry32(seed);
  const count = clamp(Math.floor(params.count), 1, 200);

  const stylePool = params.styles?.length ? STYLES.filter((s) => params.styles!.includes(s.id)) : STYLES;
  const zonePool = params.zones?.length ? ZONES.filter((z) => params.zones!.includes(z.id)) : ZONES;
  const dayPool = params.dayparts?.length ? DAYPARTS.filter((d) => params.dayparts!.includes(d.id)) : DAYPARTS;

  const shareSum = Object.values(ctx.styleShares).reduce((a, b) => a + b, 0) || 1;
  const styleCounts = { ...ctx.styleCounts };
  const cellCounts = { ...ctx.cellCounts };
  let total = Object.values(styleCounts).reduce((a, b) => a + b, 0);
  const sigs = new Set<string>();
  const out: PlannedTrack[] = [];

  for (let i = 0; i < count; i++) {
    const deficits = stylePool.map((s) =>
      Math.max(0.04, (ctx.styleShares[s.id] / shareSum) * (total + 1) - (styleCounts[s.id] ?? 0)),
    );
    const style = weighted(rng, stylePool, deficits).id;

    const cells: { z: ZoneId; d: DaypartId }[] = [];
    const cw: number[] = [];
    for (const z of zonePool) {
      for (const d of dayPool) {
        cells.push({ z: z.id, d: d.id });
        const n = cellCounts[`${style}|${z.id}|${d.id}`] ?? 0;
        cw.push((z.styleW[style] * z.dayW[d.id]) / (1 + n * 0.8));
      }
    }
    const cell = weighted(rng, cells, cw);

    let planned: { spec: PromptSpec; energy: number } | null = null;
    let prompt = "";
    for (let attempt = 0; attempt < 30; attempt++) {
      const cand = buildSpec(rng, style, cell.z, cell.d, params);
      const sig = `${cand.spec.subgenre}|${cand.spec.lead}|${cand.spec.bpm}|${cand.spec.keyName}`;
      const p = buildPrompt(cand.spec);
      if (sigs.has(sig) || ctx.usedPrompts.has(p)) continue;
      sigs.add(sig);
      planned = cand;
      prompt = p;
      break;
    }
    if (!planned) {
      planned = buildSpec(rng, style, cell.z, cell.d, params);
      prompt = buildPrompt(planned.spec);
    }
    ctx.usedPrompts.add(prompt);

    const title = makeTitle(rng, ctx.usedTitles, { style, zone: cell.z, daypart: cell.d });
    out.push({ title, spec: planned.spec, energy: planned.energy, prompt });

    styleCounts[style] = (styleCounts[style] ?? 0) + 1;
    const key = `${style}|${cell.z}|${cell.d}`;
    cellCounts[key] = (cellCounts[key] ?? 0) + 1;
    total++;
  }
  return out;
}
