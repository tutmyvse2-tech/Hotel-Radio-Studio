"use client";

import {
  ArrowDown, ArrowUp, Ban, ClipboardCopy, Copy, Download, FileText, FolderOpen, MoreHorizontal, Mic, Pause, Play,
  RefreshCw, Search, Sparkles, Terminal, Trash2, Undo2,
} from "lucide-react";
import { memo, useEffect, useMemo, useState } from "react";
import {
  DAYPARTS, DEFECT_REASONS, STYLES, ZONES, bassRu, daypartRu, defectRu, drumsRu, leadRu, styleRu, subgenreRu, zoneRu,
} from "@/lib/catalog";
import { fmtClock, fmtDuration } from "@/lib/format";
import type { TrackDTO } from "@/lib/types";
import { cliCommand, useActions } from "./actions";
import { usePlayer } from "./player";
import { Eq, PopMenu, SlotChips, Spinner, Stars, StatusPill, StyleChip, copyText, cx, useToast } from "./ui";

type SortKey = "number" | "title" | "status" | "slot" | "subgenre" | "bpm" | "lead" | "duration" | "rating";

const STATUS_ORDER: Record<string, number> = { review: 0, generating: 1, queued: 2, approved: 3, defect: 4, failed: 5 };

const STATUS_FILTERS: { id: string; label: string; statuses: string[] | null }[] = [
  { id: "all", label: "Все", statuses: null },
  { id: "pending", label: "Ожидают", statuses: ["queued", "generating"] },
  { id: "review", label: "На проверке", statuses: ["review"] },
  { id: "approved", label: "Принято", statuses: ["approved"] },
  { id: "defect", label: "Брак", statuses: ["defect"] },
  { id: "failed", label: "Ошибки", statuses: ["failed"] },
];

export function trackSummary(t: TrackDTO): string {
  return `${t.code} | ${t.title} | ${styleRu(t.style)} / ${subgenreRu(t.subgenre)} | ${zoneRu(t.zone)} · ${daypartRu(t.daypart)} | ${t.bpm} BPM · ${t.keyName} | ${leadRu(t.lead)}${t.vocal ? " | вокал" : ""}`;
}

export function DefectMenu({ onPick, label }: { onPick: (reason: string) => void; label?: boolean }) {
  return (
    <PopMenu
      title="Отметить как брак"
      width={230}
      button={
        <span className="flex items-center gap-1 px-1 text-xs font-medium text-red-300">
          <Ban size={14} />
          {label ? "Брак" : null}
        </span>
      }
      items={DEFECT_REASONS.map((r) => ({ label: r.ru, onClick: () => onPick(r.id) }))}
    />
  );
}

const Row = memo(function Row({ t, isCurrent, isPlaying, onPlay }: { t: TrackDTO; isCurrent: boolean; isPlaying: boolean; onPlay: (t: TrackDTO) => void }) {
  const a = useActions();
  const toast = useToast();
  const reviewable = t.hasFile && ["review", "approved", "defect"].includes(t.status);

  const copy = async (text: string, msg: string) => {
    const ok = await copyText(text);
    toast(ok ? msg : "Не удалось скопировать", ok ? "ok" : "err");
  };

  return (
    <tr className={cx("row", isCurrent && "playing", (t.status === "queued" || t.status === "failed") && "dim")} onDoubleClick={() => t.hasFile && onPlay(t)}>
      <td className="whitespace-nowrap">
        <div className="flex items-center gap-2">
          {isCurrent ? <Eq paused={!isPlaying} /> : null}
          <div>
            <div className="mono text-[0.8rem] font-semibold text-amber-100/90">{t.code}</div>
            <div className="text-[0.68rem] text-slate-500">партия {t.batchNumber}</div>
          </div>
        </div>
      </td>
      <td className="max-w-[230px]">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-semibold">{t.title}</span>
          {t.vocal ? <Mic size={13} className="shrink-0 text-pink-300" aria-label="вокал" /> : null}
        </div>
        <div className="truncate text-xs text-slate-500">{t.fileName ?? "файл ещё не создан"}</div>
      </td>
      <td className="min-w-[150px]">
        <div className="flex flex-col items-start gap-1.5">
          <StatusPill status={t.status} />
          {t.status === "generating" ? <div className="shimmer h-1 w-24 rounded-full" /> : null}
          {t.status === "failed" ? (
            <span className="max-w-[190px] truncate text-xs text-orange-300/80" title={t.error ?? ""}>
              {t.error ?? "ошибка"}
            </span>
          ) : null}
          {t.status === "review" || t.status === "approved" ? (
            <div className="flex items-center gap-1">
              <Stars value={t.rating} onChange={(n) => a.rate(t, n)} size={15} />
              <DefectMenu onPick={(r) => a.defect(t, r)} />
            </div>
          ) : null}
          {t.status === "defect" ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-red-300/90">{defectRu(t.defectReason) || "брак"}</span>
              {reviewable ? (
                <button className="icon-btn !h-6 !w-6" title="Вернуть в проверку" onClick={() => a.unreview(t)}>
                  <Undo2 size={13} />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </td>
      <td className="min-w-[130px]">
        <SlotChips zone={t.zone} daypart={t.daypart} />
      </td>
      <td className="min-w-[150px]">
        <div className="flex flex-col items-start gap-1">
          <StyleChip id={t.style} />
          <span className="text-xs text-slate-300">{subgenreRu(t.subgenre)}</span>
        </div>
      </td>
      <td className="whitespace-nowrap">
        <div className="font-semibold tabular-nums">{t.bpm} <span className="text-xs font-normal text-slate-500">BPM</span></div>
        <div className="text-xs text-slate-400">{t.keyName}</div>
        <div className="mt-1 flex gap-0.5" title={`Энергия ${t.energy}/5`}>
          {[1, 2, 3, 4, 5].map((i) => (
            <i key={i} className={cx("h-1 w-2.5 rounded-full", i <= t.energy ? "bg-amber-300/80" : "bg-white/10")} />
          ))}
        </div>
      </td>
      <td className="min-w-[140px] text-[0.82rem]">
        <div>{leadRu(t.lead)}</div>
        <div className="text-xs text-slate-500">{drumsRu(t.drums).split(",")[0]}</div>
      </td>
      <td className="whitespace-nowrap font-semibold tabular-nums">{fmtDuration(t.durationSec)}</td>
      <td className="whitespace-nowrap">
        <div className="flex items-center gap-0.5">
          <button
            className={cx("icon-btn", isCurrent && isPlaying && "accent")}
            disabled={!t.hasFile}
            title={t.hasFile ? "Слушать" : "Файла ещё нет"}
            onClick={() => onPlay(t)}
          >
            {isCurrent && isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
          </button>
          <button className="icon-btn" title="Копировать промпт" onClick={() => copy(t.prompt, `Промпт ${t.code} скопирован`)}>
            <Copy size={16} />
          </button>
          {t.status === "defect" || t.status === "failed" ? (
            <button className="icon-btn accent" title="Перегенерировать с усилением чистоты" onClick={() => a.regenerate(t, true)}>
              <Sparkles size={16} />
            </button>
          ) : null}
          <PopMenu
            title="Ещё действия"
            width={290}
            button={<MoreHorizontal size={18} />}
            items={[
              { label: "Копировать команду fmusic", icon: <Terminal size={15} />, onClick: () => copy(cliCommand(t, a.settings), "Команда fmusic скопирована") },
              { label: "Копировать название и признаки", icon: <ClipboardCopy size={15} />, onClick: () => copy(trackSummary(t), "Признаки скопированы") },
              { label: "Копировать путь к файлу", icon: <FileText size={15} />, onClick: () => (t.filePath ? copy(t.filePath, "Путь скопирован") : toast("Файла ещё нет", "info")) },
              { label: "Показать в папке", icon: <FolderOpen size={15} />, onClick: () => a.reveal(t) },
              { label: "Скачать аудиофайл", icon: <Download size={15} />, onClick: () => t.hasFile && window.open(`/api/audio/${t.id}?download=1`, "_blank") },
              { divider: true, label: "" },
              { label: "Подробности, правка промпта…", icon: <FileText size={15} />, onClick: () => a.openDetail(t) },
              ...(reviewable && t.status !== "review" ? [{ label: "Вернуть в проверку", icon: <Undo2 size={15} />, onClick: () => a.unreview(t) }] : []),
              { label: "Перегенерировать как есть", icon: <RefreshCw size={15} />, onClick: () => a.regenerate(t, false) },
              { label: "Перегенерировать чище (анти-хрип)", icon: <Sparkles size={15} />, onClick: () => a.regenerate(t, true) },
              { divider: true, label: "" },
              { label: "Удалить трек", icon: <Trash2 size={15} />, danger: true, onClick: () => a.remove(t) },
            ]}
          />
        </div>
      </td>
    </tr>
  );
});

const HEADERS: { key: SortKey | null; label: string }[] = [
  { key: "number", label: "Код" },
  { key: "title", label: "Название" },
  { key: "status", label: "Статус" },
  { key: "slot", label: "Зона / слот" },
  { key: "subgenre", label: "Поджанр" },
  { key: "bpm", label: "Темп / лад" },
  { key: "lead", label: "Ведущий тембр" },
  { key: "duration", label: "Длительность" },
  { key: null, label: "Действия" },
];

export function TrackBrowser({
  tracks, mode, loading, empty,
}: {
  tracks: TrackDTO[];
  mode: "batch" | "library";
  loading?: boolean;
  empty?: React.ReactNode;
}) {
  const player = usePlayer();
  const { setQueue, play, current, playing } = player;
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [style, setStyle] = useState("");
  const [zone, setZone] = useState("");
  const [daypart, setDaypart] = useState("");
  const [minRating, setMinRating] = useState(0);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "number", dir: 1 });
  // Лимит показываемых строк хранится вместе с ключом фильтров: при их смене он
  // сбрасывается сам, без setState из эффекта.
  const [limitState, setLimitState] = useState<{ key: string; value: number }>({ key: "", value: 150 });
  const filterKey = `${mode}|${status}|${style}|${zone}|${daypart}|${q}|${minRating}`;
  const limit = limitState.key === filterKey ? limitState.value : 150;

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of STATUS_FILTERS) c[f.id] = f.statuses ? tracks.filter((t) => f.statuses!.includes(t.status)).length : tracks.length;
    return c;
  }, [tracks]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const st = STATUS_FILTERS.find((f) => f.id === status)?.statuses;
    let list = tracks.filter((t) => {
      if (mode === "batch" && st && !st.includes(t.status)) return false;
      if (style && t.style !== style) return false;
      if (zone && t.zone !== zone) return false;
      if (daypart && t.daypart !== daypart) return false;
      if (minRating && (t.rating ?? 0) < minRating) return false;
      if (needle) {
        const hay = `${t.code} ${t.title} ${subgenreRu(t.subgenre)} ${leadRu(t.lead)} ${bassRu(t.bass)} ${t.keyName} ${styleRu(t.style)} ${zoneRu(t.zone)} ${daypartRu(t.daypart)}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const val = (t: TrackDTO): string | number => {
      switch (sort.key) {
        case "title": return t.title.toLowerCase();
        case "status": return STATUS_ORDER[t.status] ?? 9;
        case "slot": return `${ZONES.findIndex((z) => z.id === t.zone)}${DAYPARTS.findIndex((d) => d.id === t.daypart)}`;
        case "subgenre": return `${t.style}${t.subgenre}`;
        case "bpm": return t.bpm;
        case "lead": return t.lead;
        case "duration": return t.durationSec ?? 0;
        case "rating": return t.rating ?? 0;
        default: return t.number;
      }
    };
    list = [...list].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      return (x < y ? -1 : x > y ? 1 : a.number - b.number) * sort.dir;
    });
    return list;
  }, [tracks, q, status, style, zone, daypart, minRating, sort, mode]);

  const playable = useMemo(() => visible.filter((t) => t.hasFile), [visible]);

  useEffect(() => {
    setQueue(playable);
  }, [playable, setQueue]);

  const shown = visible.slice(0, limit);
  const firstReview = playable.find((t) => t.status === "review");
  const totalDur = playable.reduce((a, t) => a + (t.durationSec ?? 0), 0);

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: 1 }));

  return (
    <div className="flex flex-col gap-3">
      {/* Фильтры */}
      <div className="flex flex-wrap items-center gap-2">
        {mode === "batch"
          ? STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setStatus(f.id)}
                className={cx("chip chip-toggle", status === f.id && "on")}
                disabled={f.id !== "all" && counts[f.id] === 0}
                style={f.id !== "all" && counts[f.id] === 0 ? { opacity: 0.4 } : undefined}
              >
                {f.label} <span className="tabular-nums opacity-70">{counts[f.id]}</span>
              </button>
            ))
          : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input className="input !w-48 !pl-8" placeholder="Поиск: код, название…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className="select !w-36" value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Стиль">
            <option value="">Все стили</option>
            {STYLES.map((s) => (
              <option key={s.id} value={s.id}>{s.ru}</option>
            ))}
          </select>
          <select className="select !w-40" value={zone} onChange={(e) => setZone(e.target.value)} aria-label="Зона">
            <option value="">Все зоны</option>
            {ZONES.map((z) => (
              <option key={z.id} value={z.id}>{z.emoji} {z.ru}</option>
            ))}
          </select>
          <select className="select !w-40" value={daypart} onChange={(e) => setDaypart(e.target.value)} aria-label="Время суток">
            <option value="">Любое время</option>
            {DAYPARTS.map((d) => (
              <option key={d.id} value={d.id}>{d.emoji} {d.ru}</option>
            ))}
          </select>
          <select className="select !w-40" value={minRating} onChange={(e) => setMinRating(Number(e.target.value))} aria-label="Минимальная оценка">
            <option value={0}>Любая оценка</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>★ {n}+</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
        <span>
          Показано <b className="text-slate-200">{visible.length}</b> из {tracks.length}
          {playable.length ? <> · эфир списка <b className="text-slate-200">{fmtClock(totalDur)}</b> ({playable.length} с аудио)</> : null}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {firstReview && mode === "batch" ? (
            <button className="btn btn-sm" onClick={() => play(firstReview)} title="Включить первый непроверенный трек и идти по списку">
              <Play size={14} /> Начать проверку
            </button>
          ) : null}
          <button className="btn btn-sm btn-primary" disabled={!playable.length} onClick={() => playable[0] && play(playable[0])}>
            <Play size={14} fill="currentColor" /> Слушать список по кольцу
          </button>
        </div>
      </div>

      {/* Таблица */}
      <div className="card overflow-hidden">
        <div className="max-h-[68vh] overflow-auto">
          <table className="tbl min-w-[1080px]">
            <thead>
              <tr>
                {HEADERS.map((h) => (
                  <th key={h.label} className={cx(h.key && "sortable")} onClick={() => h.key && toggleSort(h.key)}>
                    <span className="inline-flex items-center gap-1">
                      {h.label}
                      {h.key && sort.key === h.key ? sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : null}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <Row key={t.id} t={t} isCurrent={current?.id === t.id} isPlaying={playing} onPlay={play} />
              ))}
            </tbody>
          </table>
          {!visible.length ? (
            <div className="px-6 py-14 text-center text-sm text-slate-400">
              {loading ? (
                <span className="inline-flex items-center gap-2"><Spinner /> Загрузка…</span>
              ) : (
                (tracks.length ? "Ничего не найдено по текущим фильтрам." : empty) ?? "Здесь пока пусто."
              )}
            </div>
          ) : null}
        </div>
        {visible.length > limit ? (
          <div className="border-t border-white/10 p-3 text-center">
            <button className="btn btn-sm" onClick={() => setLimitState({ key: filterKey, value: limit + 200 })}>
              Показать ещё 200 (всего {visible.length})
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
