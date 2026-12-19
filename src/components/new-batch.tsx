"use client";

import { AlertTriangle, ArrowLeft, Check, Copy, FolderOpen, Rocket, Shuffle, Sparkles, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  DAYPARTS, DRUMS, STYLES, ZONES, bassRu, leadRu, subgenreRu, type DaypartId, type StyleId, type ZoneId,
} from "@/lib/catalog";
import { affordableTracks, canLaunch, estimateCredits, estimateSummary, fmtCredits, fmtShare, verdictLabel } from "@/lib/credits";
import { fmtClock, fmtHuman } from "@/lib/format";
import type { LintIssue, PlannedTrack } from "@/lib/promptgen";
import type { AppSettings } from "@/lib/types";
import { api } from "./api";
import { FolderPicker } from "./folder-picker";
import { Modal, ProgressBar, SlotChips, Spinner, StyleChip, copyText, cx, useToast } from "./ui";

type PreviewItem = PlannedTrack & { code: string; lint: LintIssue[] };

const SIZES = [10, 20, 30];

function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

export function NewBatchModal({
  settings, credits, avgDuration, engineMode, onClose, onCreated, onSettingsChange,
}: {
  settings: AppSettings;
  credits: number | null;
  avgDuration: number | null;
  engineMode: string;
  onClose: () => void;
  onCreated: (batch: { id: number; number: number }) => void;
  onSettingsChange: (patch: Partial<AppSettings>) => Promise<void>;
}) {
  const toast = useToast();
  const [count, setCount] = useState(10);
  const [styles, setStyles] = useState<StyleId[]>([]);
  const [zones, setZones] = useState<ZoneId[]>([]);
  const [dayparts, setDayparts] = useState<DaypartId[]>([]);
  const [vocalShare, setVocalShare] = useState(10);
  const [allowNoDrums, setAllowNoDrums] = useState(true);
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<PreviewItem[]>([]);
  const [seed, setSeed] = useState<number | null>(null);
  const [pickFolder, setPickFolder] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [serverBlock, setServerBlock] = useState<string | null>(null);

  const params = () => ({ count, styles, zones, dayparts, vocalShare: vocalShare / 100, allowNoDrums });

  const preview = async (newSeed?: boolean) => {
    setBusy(true);
    try {
      const res = await api<{ seed: number; items: PreviewItem[] }>("/api/batches", {
        method: "POST",
        json: { preview: true, params: { ...params(), seed: newSeed || seed == null ? undefined : seed } },
      });
      setItems(res.items);
      setSeed(res.seed);
      setStep(2);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось сформировать промпты", "err");
    } finally {
      setBusy(false);
    }
  };

  const launch = async () => {
    setBusy(true);
    try {
      const created = await api<{ id: number; number: number }>("/api/batches", {
        method: "POST",
        json: {
          params: { ...params(), seed: seed ?? undefined },
          items: items.map((i) => ({ title: i.title, spec: i.spec, energy: i.energy })),
        },
      });
      toast(`Партия ${created.number} запущена: ${items.length} композиций`);
      onCreated(created);
    } catch (e) {
      // Сервер мог отказать (409), даже если в форме оценка была зелёной —
      // например, кредиты потратила другая вкладка. Причину показываем целиком.
      const msg = e instanceof Error ? e.message : "Не удалось создать партию";
      setServerBlock(msg);
      toast(msg, "err");
      setBusy(false);
    }
  };

  const est = (n: number) => n * (avgDuration ?? settings.expectedDurationSec);

  // Демо-движок ничего не списывает — оценка обязана это учитывать, иначе она врёт.
  const demo = engineMode === "demo" || settings.engine === "demo";
  const estCredits = useMemo(
    () =>
      estimateCredits({
        tracks: items.length || count,
        perTrack: settings.creditsPerTrack,
        monthly: settings.creditsMonthly,
        remaining: credits,
        demo,
      }),
    [items.length, count, settings.creditsPerTrack, settings.creditsMonthly, credits, demo],
  );
  const verdictClass =
    estCredits.verdict === "ok"
      ? "border-emerald-400/40 text-emerald-300"
      : estCredits.verdict === "tight"
        ? "border-amber-400/40 text-amber-200"
        : estCredits.verdict === "over"
          ? "border-red-400/40 text-red-300"
          : "text-slate-400";
  const barColor =
    estCredits.verdict === "over" ? "#f87171" : estCredits.verdict === "tight" ? "#fbbf24" : "#e8b563";
  const gate = canLaunch(estCredits);
  const maxTracks = affordableTracks(estCredits);
  const canTrim = gate.blocked && maxTracks != null && maxTracks > 0 && maxTracks < items.length;
  const lintBad = useMemo(() => items.filter((i) => i.lint.some((l) => l.level === "error")).length, [items]);

  return (
    <>
      <Modal
        width="max-w-5xl"
        onClose={onClose}
        title={
          <span className="flex items-center gap-2">
            <Sparkles size={18} className="text-amber-300" />
            {step === 1 ? "Новая партия" : `Предпросмотр промптов · ${items.length}`}
          </span>
        }
        footer={
          step === 1 ? (
            <>
              <span className="mr-auto text-xs text-slate-400">
                ≈ {fmtCredits(estCredits.total)} кредитов
                {estCredits.percentOfMonthly != null ? <> · {fmtShare(estCredits.percentOfMonthly)} лимита</> : null}
                {estCredits.verdict === "over" ? <> · <span className="text-red-300">не хватает {fmtCredits(estCredits.shortfall)}</span></> : null}
                {" · "}объём эфира ≈ {fmtHuman(est(count))}
              </span>
              <button className="btn" onClick={onClose}>Отмена</button>
              <button className="btn btn-primary" onClick={() => preview(true)} disabled={busy}>
                {busy ? <Spinner /> : <Sparkles size={16} />} Сформировать промпты
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => setStep(1)} disabled={busy}><ArrowLeft size={15} /> Параметры</button>
              <button className="btn" onClick={() => preview(true)} disabled={busy}><Shuffle size={15} /> Перемешать</button>
              <button
                className="btn"
                onClick={async () => {
                  const ok = await copyText(items.map((i) => `${i.code} — ${i.title}\n${i.prompt}`).join("\n\n"));
                  toast(ok ? "Все промпты скопированы" : "Не удалось скопировать", ok ? "ok" : "err");
                }}
              >
                <Copy size={15} /> Копировать все
              </button>
              <button
                className="btn btn-primary"
                onClick={launch}
                disabled={busy || !items.length || gate.blocked}
                title={gate.blocked ? gate.reason : undefined}
              >
                {busy ? <Spinner /> : <Rocket size={16} />} Запустить генерацию ({items.length})
              </button>
            </>
          )
        }
      >
        {step === 1 ? (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col gap-5">
              <section>
                <div className="label mb-2">Размер партии</div>
                <div className="flex flex-wrap items-center gap-2">
                  {SIZES.map((n) => (
                    <button key={n} className={cx("chip chip-toggle !px-5 !text-base", count === n && "on")} onClick={() => setCount(n)}>
                      {n}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={200}
                    className="input !w-24"
                    value={count}
                    onChange={(e) => setCount(Math.min(200, Math.max(1, Number(e.target.value) || 1)))}
                    aria-label="Другое количество"
                  />
                  <span className="text-sm text-slate-400">треков</span>
                </div>
              </section>

              <section>
                <div className="label mb-2">Стили <span className="normal-case tracking-normal text-slate-500">· пусто = авто по плану</span></div>
                <div className="flex flex-wrap gap-2">
                  {STYLES.map((s) => (
                    <button
                      key={s.id}
                      className={cx("chip chip-toggle", styles.includes(s.id) && "on")}
                      onClick={() => setStyles(toggle(styles, s.id))}
                      title={s.blurb}
                    >
                      <i className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                      {s.ru}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="label mb-2">Зоны отеля <span className="normal-case tracking-normal text-slate-500">· пусто = все</span></div>
                <div className="flex flex-wrap gap-2">
                  {ZONES.map((z) => (
                    <button key={z.id} className={cx("chip chip-toggle", zones.includes(z.id) && "on")} onClick={() => setZones(toggle(zones, z.id))}>
                      {z.emoji} {z.ru}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="label mb-2">Время суток <span className="normal-case tracking-normal text-slate-500">· пусто = все</span></div>
                <div className="flex flex-wrap gap-2">
                  {DAYPARTS.map((d) => (
                    <button key={d.id} className={cx("chip chip-toggle", dayparts.includes(d.id) && "on")} onClick={() => setDayparts(toggle(dayparts, d.id))}>
                      {d.emoji} {d.ru} <span className="text-slate-500">{d.hours}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <div className="flex flex-col gap-5">
              <section className="card-flat p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="label">Кредиты на партию</div>
                  <span className={cx("chip", verdictClass)}>{verdictLabel(estCredits)}</span>
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-semibold tabular-nums">{fmtCredits(estCredits.total)}</span>
                  <span className="text-xs text-slate-400">
                    {estCredits.percentOfMonthly != null
                      ? <>из {fmtCredits(estCredits.monthly)} в месяц · {fmtShare(estCredits.percentOfMonthly)}</>
                      : "месячный лимит не задан"}
                  </span>
                </div>
                <ProgressBar className="mt-2" value={Math.min(1, estCredits.percentOfMonthly ?? 0)} color={barColor} />
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{estimateSummary(estCredits)}</p>
                {gate.blocked ? (
                  <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-red-300">
                    <AlertTriangle size={12} className="mt-0.5 flex-none" /> Запуск будет заблокирован, пока кредитов не хватает.
                    {maxTracks != null && maxTracks > 0 ? <> Влезет максимум {maxTracks}.</> : null}
                  </p>
                ) : null}
                {estCredits.remaining != null ? (
                  <p className="mt-1 text-xs text-slate-500">Доступно на аккаунте сейчас: <b className="text-slate-300">{fmtCredits(estCredits.remaining)}</b></p>
                ) : null}
              </section>

              <section className="card-flat p-4">
                <div className="label mb-2">Вокал и ударные</div>
                <div className="flex items-center gap-3">
                  <input type="range" className="flex-1" min={0} max={40} step={5} value={vocalShare} onChange={(e) => setVocalShare(Number(e.target.value))} />
                  <span className="w-28 text-sm">вокал: <b className="text-amber-200">{vocalShare}%</b></span>
                </div>
                <p className="mt-1 text-xs text-slate-500">Вокальные треки: «whisper-soft minimal vocal, tucked back». Эмбиент и релакс — всегда инструментал.</p>
                <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={allowNoDrums} onChange={(e) => setAllowNoDrums(e.target.checked)} />
                  Разрешить треки без ударных (спа, эмбиент, ночь)
                </label>
              </section>

              <section className="card-flat p-4">
                <div className="label mb-2">Каталог партии</div>
                <div className="mono break-all text-xs text-slate-300">{settings.rootDir}</div>
                <div className="mt-1 text-xs text-slate-500">внутри создастся отдельная папка <span className="mono">B###_дата_время</span></div>
                <button className="btn btn-sm mt-3" onClick={() => setPickFolder(true)}>
                  <FolderOpen size={14} /> Выбрать другую папку
                </button>
              </section>

              <section className="card-flat p-4 text-xs leading-relaxed text-slate-400">
                <div className="label mb-2 !text-amber-200/80">Правила скила «чистый звук»</div>
                <ul className="list-disc space-y-1 pl-4">
                  <li>ударные — органика, 2–3 элемента, «kept quiet and low in the mix»</li>
                  <li>бас натуральный, без sub-bass / 808 / saturation</li>
                  <li>в конце: «clean high-fidelity… plenty of headroom» и «No distortion, no clipping…»</li>
                  <li>каждый трек получает уникальное имя, код LF-#### и набор признаков</li>
                </ul>
              </section>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {gate.blocked ? (
              <div className="card-flat border-red-400/40 p-3 text-xs leading-relaxed text-red-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 flex-none" />
                  <div>
                    <b>Запуск заблокирован.</b> {gate.reason}
                    {canTrim ? (
                      <button className="btn btn-sm ml-2" onClick={() => { setItems(items.slice(0, maxTracks)); setServerBlock(null); }}>
                        Оставить {maxTracks}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
            {serverBlock ? (
              <div className="card-flat border-red-400/40 p-3 text-xs leading-relaxed text-red-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={14} className="mt-0.5 flex-none" />
                  <div>
                    <b>Сервер не разрешил запуск.</b> {serverBlock}
                  </div>
                  <button className="icon-btn ml-auto" title="Скрыть" onClick={() => setServerBlock(null)}><X size={14} /></button>
                </div>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
              <span>
                Оценка объёма эфира: <b className="text-amber-200">{fmtClock(est(items.length))}</b> ({fmtHuman(est(items.length))})
              </span>
              <span className="text-slate-500">·</span>
              <span>
                Кредиты ≈ <b className={estCredits.verdict === "over" ? "text-red-300" : undefined}>{fmtCredits(estCredits.total)}</b>
                {estCredits.percentOfMonthly != null ? <> · {fmtShare(estCredits.percentOfMonthly)} лимита</> : null}
              </span>
              {estCredits.verdict === "over" ? (
                <span className="chip border-red-400/40 text-red-300"><AlertTriangle size={12} /> не хватит {fmtCredits(estCredits.shortfall)}</span>
              ) : null}
              {lintBad ? (
                <span className="chip border-red-400/40 text-red-300"><AlertTriangle size={12} /> замечаний к промптам: {lintBad}</span>
              ) : (
                <span className="chip border-emerald-400/40 text-emerald-300"><Check size={12} /> все промпты чистые</span>
              )}
            </div>
            <div className="flex flex-col gap-2">
              {items.map((it, i) => {
                const bad = it.lint.some((l) => l.level === "error");
                return (
                  <div key={it.code + it.title} className="card-flat px-3.5 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                      <span className="mono w-[4.6rem] text-xs font-semibold text-amber-100/90">{it.code}</span>
                      <span className="min-w-[160px] flex-1 font-semibold">{it.title}</span>
                      <StyleChip id={it.spec.style} />
                      <span className="w-40 text-xs text-slate-300">{subgenreRu(it.spec.subgenre)}</span>
                      <div className="w-36"><SlotChips zone={it.spec.zone} daypart={it.spec.daypart} /></div>
                      <span className="w-32 text-xs text-slate-400">{it.spec.bpm} BPM · {it.spec.keyName}</span>
                      <span className="hidden w-44 text-xs text-slate-400 xl:block">
                        {leadRu(it.spec.lead)} · {DRUMS[it.spec.drums]?.none ? "без ударных" : bassRu(it.spec.bass)}
                      </span>
                      <span className={cx("chip", bad ? "border-red-400/40 text-red-300" : "border-emerald-400/30 text-emerald-300")} title={it.lint.map((l) => l.text).join("; ")}>
                        {bad ? <AlertTriangle size={11} /> : <Check size={11} />} {bad ? "замечание" : "чисто"}
                      </span>
                      <button className="btn btn-sm" onClick={() => setOpen(open === i ? null : i)}>{open === i ? "Скрыть" : "Промпт"}</button>
                      <button className="icon-btn" title="Убрать из партии" onClick={() => setItems(items.filter((_, k) => k !== i))}>
                        <X size={15} />
                      </button>
                    </div>
                    {open === i ? (
                      <p className="mt-2 rounded-lg bg-black/30 p-3 text-[0.8rem] leading-relaxed text-slate-300">{it.prompt}</p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
      {pickFolder ? (
        <FolderPicker
          initial={settings.rootDir}
          onClose={() => setPickFolder(false)}
          onSelect={async (dir) => {
            setPickFolder(false);
            await onSettingsChange({ rootDir: dir });
          }}
        />
      ) : null}
    </>
  );
}
