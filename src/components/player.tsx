"use client";

import {
  Ban, Pause, Play, Repeat, SkipBack, SkipForward, Undo2, Volume2, Zap,
} from "lucide-react";
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from "react";
import { DEFECT_REASONS, defectRu } from "@/lib/catalog";
import { fmtDuration } from "@/lib/format";
import type { TrackDTO } from "@/lib/types";
import { useActions } from "./actions";
import { Eq, PopMenu, SlotChips, Stars, StyleChip, cx } from "./ui";

const TimeCtx = createContext<{ time: number; duration: number }>({ time: 0, duration: 0 });
export const usePlayerTime = () => useContext(TimeCtx);

interface PlayerValue {
  current: TrackDTO | null;
  playing: boolean;
  speed: number;
  volume: number;
  autoNext: boolean;
  queueLength: number;
  position: number;
  setQueue: (list: TrackDTO[]) => void;
  play: (t: TrackDTO) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  setSpeed: (v: number) => void;
  setVolume: (v: number) => void;
  setAutoNext: (v: boolean) => void;
}

const PlayerCtx = createContext<PlayerValue | null>(null);

export function usePlayer(): PlayerValue {
  const v = useContext(PlayerCtx);
  if (!v) throw new Error("PlayerProvider отсутствует");
  return v;
}

const clampSpeed = (v: number) => Math.min(3, Math.max(0.5, Math.round(v * 100) / 100));

export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const queueRef = useRef<TrackDTO[]>([]);
  const [queue, setQueueState] = useState<TrackDTO[]>([]);
  const currentIdRef = useRef<number | null>(null);
  const lastIndexRef = useRef(0);
  const speedRef = useRef(1);
  const errorStreak = useRef(0);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [snapshot, setSnapshot] = useState<TrackDTO | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeedState] = useState(1);
  const [volume, setVolumeState] = useState(0.9);
  const [autoNext, setAutoNextState] = useState(true);

  // Настройки плеера читаем из localStorage после первого рендера: так разметка
  // не расходится с серверной при гидратации, а setState не вызывается синхронно
  // из тела эффекта (каскадный рендер).
  useEffect(() => {
    let alive = true;
    void (async () => {
      await Promise.resolve();
      if (!alive) return;
      const sp = Number(localStorage.getItem("hr.speed"));
      if (sp >= 0.5 && sp <= 3) {
        speedRef.current = sp;
        setSpeedState(sp);
      }
      const vol = localStorage.getItem("hr.volume");
      if (vol !== null && Number(vol) >= 0 && Number(vol) <= 1) setVolumeState(Number(vol));
      setAutoNextState(localStorage.getItem("hr.autonext") !== "0");
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const applyRate = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    a.defaultPlaybackRate = speedRef.current;
    a.playbackRate = speedRef.current;
    a.preservesPitch = true;
  }, []);

  const setQueue = useCallback((list: TrackDTO[]) => {
    queueRef.current = list;
    setQueueState(list);
    const idx = list.findIndex((x) => x.id === currentIdRef.current);
    if (idx >= 0) lastIndexRef.current = idx;
  }, []);

  const play = useCallback(
    (t: TrackDTO) => {
      const a = audioRef.current;
      if (!a) return;
      currentIdRef.current = t.id;
      setCurrentId(t.id);
      setSnapshot(t);
      const idx = queueRef.current.findIndex((x) => x.id === t.id);
      if (idx >= 0) lastIndexRef.current = idx;
      a.src = `/api/audio/${t.id}?v=${encodeURIComponent(t.generatedAt ?? "")}`;
      applyRate();
      setTime(0);
      void a.play().catch(() => undefined);
    },
    [applyRate],
  );

  /** Следующий/предыдущий по кольцу: после последнего — снова первый. */
  const advance = useCallback(
    (dir: 1 | -1) => {
      const q = queueRef.current;
      if (!q.length) {
        audioRef.current?.pause();
        return;
      }
      let idx = q.findIndex((x) => x.id === currentIdRef.current);
      if (idx < 0) idx = dir === 1 ? lastIndexRef.current - 1 : lastIndexRef.current;
      const n = q.length;
      play(q[(((idx + dir) % n) + n) % n]);
    },
    [play],
  );

  const next = useCallback(() => advance(1), [advance]);
  const prev = useCallback(() => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    advance(-1);
  }, [advance]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (!a.src || !currentIdRef.current) {
      if (queueRef.current.length) play(queueRef.current[0]);
      return;
    }
    if (a.paused) void a.play().catch(() => undefined);
    else a.pause();
  }, [play]);

  const seek = useCallback((sec: number) => {
    const a = audioRef.current;
    if (a && Number.isFinite(sec)) a.currentTime = Math.max(0, sec);
  }, []);

  const setSpeed = useCallback(
    (v: number) => {
      const s = clampSpeed(v);
      speedRef.current = s;
      setSpeedState(s);
      localStorage.setItem("hr.speed", String(s));
      applyRate();
    },
    [applyRate],
  );

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    localStorage.setItem("hr.volume", String(v));
  }, []);

  const setAutoNext = useCallback((v: boolean) => {
    setAutoNextState(v);
    localStorage.setItem("hr.autonext", v ? "1" : "0");
  }, []);

  const current = useMemo(() => queue.find((x) => x.id === currentId) ?? snapshot, [queue, currentId, snapshot]);
  const position = useMemo(() => queue.findIndex((x) => x.id === currentId) + 1, [queue, currentId]);

  const value = useMemo<PlayerValue>(
    () => ({
      current, playing, speed, volume, autoNext,
      queueLength: queue.length, position,
      setQueue, play, toggle, next, prev, seek, setSpeed, setVolume, setAutoNext,
    }),
    [current, playing, speed, volume, autoNext, queue.length, position, setQueue, play, toggle, next, prev, seek, setSpeed, setVolume, setAutoNext],
  );
  const timeValue = useMemo(() => ({ time, duration }), [time, duration]);

  return (
    <PlayerCtx.Provider value={value}>
      <TimeCtx.Provider value={timeValue}>{children}</TimeCtx.Provider>
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onPlaying={() => {
          errorStreak.current = 0;
          applyRate();
        }}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          applyRate();
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onEnded={() => advance(1)}
        onError={() => {
          errorStreak.current += 1;
          if (errorStreak.current <= queueRef.current.length) advance(1);
          else setPlaying(false);
        }}
      />
    </PlayerCtx.Provider>
  );
}

const PRESETS = [0.75, 1, 1.25, 1.5, 2, 3];

export function PlayerBar() {
  const p = usePlayer();
  const { time, duration } = usePlayerTime();
  const actions = useActions();
  const t = p.current;
  // Актуальные значения для обработчиков клавиатуры: обновляем в эффекте,
  // а не в теле рендера (нельзя читать/писать ref во время рендера).
  const ref = useRef({ p, actions });
  useEffect(() => {
    ref.current = { p, actions };
  }, [p, actions]);
  const lastReason = useRef("clip");

  const rate = useCallback((n: number) => {
    const { p: pl, actions: ac } = ref.current;
    const cur = pl.current;
    if (!cur) return;
    void pl;
    ac.rate(cur, n);
  }, []);

  const defect = useCallback((reason: string) => {
    const { p: pl, actions: ac } = ref.current;
    const cur = pl.current;
    if (!cur) return;
    lastReason.current = reason;
    void pl;
    ac.defect(cur, reason);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const pl = ref.current.p;
      if (e.key === " ") {
        e.preventDefault();
        pl.toggle();
      } else if (e.key === "ArrowRight" || e.key.toLowerCase() === "n") pl.next();
      else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "p") pl.prev();
      else if (/^[1-5]$/.test(e.key)) rate(Number(e.key));
      else if (e.key.toLowerCase() === "x") defect(lastReason.current);
      else if (e.key === "]") pl.setSpeed(pl.speed + 0.25);
      else if (e.key === "[") pl.setSpeed(pl.speed - 0.25);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [rate, defect]);

  const reviewable = !!t && t.hasFile && ["review", "approved", "defect"].includes(t.status);

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-white/10 bg-[#0b0f18]/92 backdrop-blur-xl">
      <div className="mx-auto grid max-w-[1560px] items-center gap-x-6 gap-y-2 px-4 py-3 lg:grid-cols-[minmax(240px,1.05fr)_minmax(340px,1.5fr)_minmax(340px,1.35fr)]">
        {/* Трек */}
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-white/10"
            style={{ background: "linear-gradient(135deg, rgba(232,181,99,.25), rgba(94,200,192,.15))" }}
          >
            {t && p.playing ? <Eq /> : <Play size={18} className="text-amber-200/80" />}
          </div>
          {t ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="mono text-xs text-amber-200/80">{t.code}</span>
                <StyleChip id={t.style} />
              </div>
              <div className="truncate text-[0.95rem] font-semibold leading-tight">{t.title}</div>
              <div className="mt-0.5 flex items-center gap-3 text-xs text-slate-400">
                <SlotLine t={t} />
              </div>
            </div>
          ) : (
            <div className="min-w-0 text-sm text-slate-400">
              Нажмите ▶ у любого трека — дальше плеер сам пойдёт по списку и в конце вернётся к первому.
            </div>
          )}
        </div>

        {/* Управление */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-center gap-2">
            <button className="icon-btn" onClick={p.prev} title="Предыдущий (←)">
              <SkipBack size={18} />
            </button>
            <button
              className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 text-[#1b1405] shadow-lg shadow-amber-500/20 transition hover:brightness-110 active:scale-95"
              onClick={p.toggle}
              title="Играть / пауза (Пробел)"
            >
              {p.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
            </button>
            <button className="icon-btn" onClick={p.next} title="Следующий (→)">
              <SkipForward size={18} />
            </button>
            <span
              className="chip ml-2 border-amber-300/30 bg-amber-300/10 text-amber-100"
              title="Воспроизведение по кольцу: после последнего трека списка начинается первый"
            >
              <Repeat size={12} /> по кольцу{p.queueLength ? ` · ${p.position || "–"}/${p.queueLength}` : ""}
            </span>
          </div>
          <div className="flex items-center gap-2.5 text-xs tabular-nums text-slate-400">
            <span className="w-10 text-right">{fmtDuration(time)}</span>
            <input
              type="range"
              className="flex-1"
              min={0}
              max={duration || 1}
              step={0.1}
              value={Math.min(time, duration || 1)}
              onChange={(e) => p.seek(Number(e.target.value))}
              aria-label="Перемотка"
            />
            <span className="w-10">{fmtDuration(duration)}</span>
          </div>
        </div>

        {/* Скорость / оценка */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="flex min-w-[210px] flex-1 items-center gap-2">
              <Zap size={15} className="shrink-0 text-amber-300" />
              <input
                type="range"
                className="flex-1"
                min={0.5}
                max={3}
                step={0.05}
                value={p.speed}
                onChange={(e) => p.setSpeed(Number(e.target.value))}
                aria-label="Скорость прослушивания"
              />
              <span className="w-11 text-right text-sm font-semibold tabular-nums text-amber-200">{p.speed.toFixed(2).replace(/0$/, "")}×</span>
            </div>
            <div className="flex items-center gap-1">
              {PRESETS.map((v) => (
                <button
                  key={v}
                  onClick={() => p.setSpeed(v)}
                  className={cx(
                    "rounded-md border px-1.5 py-0.5 text-[0.7rem] font-semibold tabular-nums transition",
                    Math.abs(p.speed - v) < 0.01 ? "border-amber-300/70 bg-amber-300/20 text-amber-100" : "border-white/10 text-slate-400 hover:text-white",
                  )}
                >
                  {v}×
                </button>
              ))}
            </div>
            <div className="hidden items-center gap-1.5 xl:flex">
              <Volume2 size={15} className="text-slate-400" />
              <input type="range" className="w-20" min={0} max={1} step={0.02} value={p.volume} onChange={(e) => p.setVolume(Number(e.target.value))} aria-label="Громкость" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {t && reviewable ? (
              t.status === "defect" ? (
                <>
                  <span className="chip border-red-400/45 bg-red-400/10 text-red-200">
                    <Ban size={12} /> Брак{t.defectReason ? `: ${defectRu(t.defectReason)}` : ""}
                  </span>
                  <button className="btn btn-sm" onClick={() => actions.unreview(t)}>
                    <Undo2 size={14} /> Вернуть в проверку
                  </button>
                </>
              ) : (
                <>
                  <Stars value={t.rating} onChange={rate} size={20} />
                  <PopMenu
                    title="Отметить как брак (X)"
                    width={230}
                    button={
                      <span className="flex items-center gap-1 px-1 text-xs font-semibold text-red-300">
                        <Ban size={14} /> Брак
                      </span>
                    }
                    items={DEFECT_REASONS.map((r) => ({ label: r.ru, onClick: () => defect(r.id) }))}
                  />
                </>
              )
            ) : (
              <span className="text-xs text-slate-500">{t ? "Оценка доступна после генерации" : "Оценка 1–5 или «Брак» — прямо здесь"}</span>
            )}
            <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-slate-400" title="После оценки сразу включать следующий трек">
              <input type="checkbox" checked={p.autoNext} onChange={(e) => p.setAutoNext(e.target.checked)} />
              дальше после оценки
            </label>
          </div>
        </div>
      </div>
      <div className="hidden border-t border-white/5 py-1 text-center text-[0.68rem] text-slate-500 lg:block">
        <span className="kbd">Пробел</span> пауза · <span className="kbd">←</span>/<span className="kbd">→</span> трек · <span className="kbd">1</span>–<span className="kbd">5</span> оценка ·{" "}
        <span className="kbd">X</span> брак · <span className="kbd">[</span> <span className="kbd">]</span> скорость
      </div>
    </div>
  );
}

function SlotLine({ t }: { t: TrackDTO }) {
  return (
    <div className="hidden sm:block">
      <div className="flex items-center gap-2">
        <SlotInline t={t} />
      </div>
    </div>
  );
}

function SlotInline({ t }: { t: TrackDTO }) {
  return (
    <>
      <span className="[&>div]:flex-row [&>div]:gap-2 [&>div]:items-center">
        <SlotChips zone={t.zone} daypart={t.daypart} />
      </span>
      <span className="text-slate-500">
        {t.bpm} BPM · {t.keyName}
      </span>
    </>
  );
}
