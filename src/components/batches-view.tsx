"use client";

import {
  CheckCircle2, ClipboardCopy, Eraser, FolderClosed, Layers, Pause, Play, Plus, RotateCcw, Trash2,
} from "lucide-react";
import { useState } from "react";
import { STYLE_BY_ID, type StyleId } from "@/lib/catalog";
import { fmtClock, fmtDate, fmtDuration, fmtHuman } from "@/lib/format";
import type { BatchDTO, StateDTO, TrackDTO } from "@/lib/types";
import { Modal, ProgressBar, Spinner, copyText, cx, useToast } from "./ui";
import { TrackBrowser } from "./track-table";

export type BatchAction = "pause" | "resume" | "retry" | "purge-defects";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  running: { label: "Генерация", cls: "border-sky-400/40 bg-sky-400/10 text-sky-200" },
  paused: { label: "Пауза", cls: "border-amber-300/40 bg-amber-300/10 text-amber-200" },
  done: { label: "Завершена", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200" },
};

function BatchCard({ b, active, onClick }: { b: BatchDTO; active: boolean; onClick: () => void }) {
  const s = b.stats;
  const ready = s.total - s.queued - s.generating - s.failed;
  const badge = STATUS_BADGE[b.status];
  const styles = ((b.params?.styles as StyleId[] | undefined) ?? []).filter((x) => STYLE_BY_ID[x]);
  return (
    <button
      onClick={onClick}
      className={cx(
        "card w-full p-3.5 text-left transition hover:border-white/25",
        active && "!border-amber-300/60 !bg-amber-300/[0.06]",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-base font-semibold">Партия {b.number}</span>
        <span className={cx("chip", badge.cls)}>
          {b.status === "running" ? <Spinner size={11} /> : null}
          {badge.label}
        </span>
      </div>
      <div className="mono mt-0.5 truncate text-[0.7rem] text-slate-500">{b.name}</div>
      <ProgressBar className="mt-2.5" value={s.total ? ready / s.total : 0} />
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-400">
        <span>{ready}/{s.total} готово</span>
        {s.review ? <span className="text-amber-200">проверить {s.review}</span> : null}
        {s.approved ? <span className="text-emerald-300">принято {s.approved}</span> : null}
        {s.defect ? <span className="text-red-300">брак {s.defect}</span> : null}
        {s.failed ? <span className="text-orange-300">ошибок {s.failed}</span> : null}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="text-slate-500">{fmtDate(b.createdAt)}</span>
        <span className="font-semibold text-slate-200">эфир ≈ {fmtHuman(s.durationEstimatedSec)}</span>
      </div>
      {styles.length ? (
        <div className="mt-2 flex gap-1">
          {styles.map((x) => (
            <i key={x} className="h-1.5 flex-1 rounded-full" style={{ background: STYLE_BY_ID[x].color }} title={STYLE_BY_ID[x].ru} />
          ))}
        </div>
      ) : null}
    </button>
  );
}

function AirVolume({ b }: { b: BatchDTO }) {
  const s = b.stats;
  const pending = s.queued + s.generating + s.failed;
  const avgPending = pending ? (s.durationEstimatedSec - s.durationActualSec) / pending : 0;
  return (
    <div className="card relative overflow-hidden p-4">
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-amber-300/10 blur-2xl" />
      <div className="label">Оценка объёма эфира</div>
      <div className="mt-1 flex items-baseline gap-3">
        <span className="font-display text-3xl font-semibold tabular-nums text-amber-100">{fmtClock(s.durationEstimatedSec)}</span>
        <span className="text-sm text-slate-400">≈ {fmtHuman(s.durationEstimatedSec)}</span>
      </div>
      <div className="mt-1.5 text-xs leading-relaxed text-slate-400">
        суммарная продолжительность всех песен партии: факт <b className="text-slate-200">{fmtClock(s.durationActualSec)}</b> ({s.withAudio} из {s.total} готово)
        {pending ? <> + ожидается {pending} × {fmtDuration(avgPending)} (оценка)</> : null}
        <br />
        принятые в базу: <b className="text-emerald-300">{fmtClock(s.approvedDurationSec)}</b> ({s.approved})
      </div>
    </div>
  );
}

export function BatchesView({
  state, tracks, loading, selectedId, onSelect, onNewBatch, onAction, onDelete,
}: {
  state: StateDTO;
  tracks: TrackDTO[];
  loading: boolean;
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  onNewBatch: () => void;
  onAction: (id: number, action: BatchAction) => Promise<void>;
  onDelete: (id: number, files: boolean) => Promise<void>;
}) {
  const toast = useToast();
  const batch = state.batches.find((b) => b.id === selectedId) ?? null;
  const [confirmDel, setConfirmDel] = useState(false);
  const [delFiles, setDelFiles] = useState(false);

  const allStats = state.totals;

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-3 lg:sticky lg:top-[5.5rem] lg:max-h-[calc(100vh-17rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
        <button className="btn btn-primary !h-11" onClick={onNewBatch}>
          <Plus size={17} /> Новая партия
        </button>
        <button
          onClick={() => onSelect(null)}
          className={cx("card flex items-center justify-between p-3.5 text-left transition hover:border-white/25", selectedId === null && "!border-amber-300/60 !bg-amber-300/[0.06]")}
        >
          <span className="flex items-center gap-2 font-display font-semibold"><Layers size={16} className="text-amber-300" /> Все партии</span>
          <span className="text-xs text-slate-400">{allStats.total} треков · {fmtHuman(allStats.allDurationSec)}</span>
        </button>
        {state.batches.map((b) => (
          <BatchCard key={b.id} b={b} active={b.id === selectedId} onClick={() => onSelect(b.id)} />
        ))}
        {!state.batches.length ? <p className="px-1 text-sm text-slate-500">Партий пока нет. Нажмите «Новая партия» — выберите 10, 20 или 30 композиций.</p> : null}
      </aside>

      <section className="flex min-w-0 flex-col gap-4">
        {batch ? (
          <>
            <div className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-2xl font-semibold">Партия {batch.number}</h2>
                    <span className={cx("chip", STATUS_BADGE[batch.status].cls)}>{STATUS_BADGE[batch.status].label}</span>
                    <span className="chip">{batch.engine === "demo" ? "демо-движок" : batch.engine === "fmusic" ? "Flow Music" : "ожидает старта"}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
                    <FolderClosed size={14} className="shrink-0 text-amber-300/80" />
                    <span className="mono truncate" title={batch.dirPath}>{batch.dirPath}</span>
                    <button className="icon-btn !h-6 !w-6" title="Копировать путь" onClick={async () => toast((await copyText(batch.dirPath)) ? "Путь скопирован" : "Не удалось", "ok")}>
                      <ClipboardCopy size={13} />
                    </button>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    создана {fmtDate(batch.createdAt)}
                    {batch.finishedAt ? <> · завершена {fmtDate(batch.finishedAt)}</> : null}
                    {batch.creditsBefore != null && batch.creditsAfter != null ? <> · потрачено ≈ {Math.round(batch.creditsBefore - batch.creditsAfter)} кр.</> : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {batch.status === "running" ? (
                    <button className="btn btn-sm" onClick={() => onAction(batch.id, "pause")}><Pause size={14} /> Пауза</button>
                  ) : batch.stats.queued + batch.stats.generating > 0 ? (
                    <button className="btn btn-sm btn-primary" onClick={() => onAction(batch.id, "resume")}><Play size={14} fill="currentColor" /> Продолжить</button>
                  ) : null}
                  {batch.stats.failed ? (
                    <button className="btn btn-sm" onClick={() => onAction(batch.id, "retry")}><RotateCcw size={14} /> Повторить ошибки ({batch.stats.failed})</button>
                  ) : null}
                  {batch.stats.defect ? (
                    <button className="btn btn-sm" title="Удалить аудиофайлы треков со статусом «Брак», записи останутся" onClick={() => onAction(batch.id, "purge-defects")}>
                      <Eraser size={14} /> Очистить брак
                    </button>
                  ) : null}
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      const ok = await copyText(tracks.map((t) => `${t.code} — ${t.title}\n${t.prompt}`).join("\n\n"));
                      toast(ok ? `Скопировано промптов: ${tracks.length}` : "Не удалось скопировать", ok ? "ok" : "err");
                    }}
                  >
                    <ClipboardCopy size={14} /> Все промпты
                  </button>
                  <button className="btn btn-sm btn-danger" onClick={() => setConfirmDel(true)}><Trash2 size={14} /> Удалить</button>
                </div>
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-[1.25fr_1fr]">
              <AirVolume b={batch} />
              <div className="card grid grid-cols-3 gap-2 p-4 text-center">
                {[
                  ["Готово", batch.stats.total - batch.stats.queued - batch.stats.generating - batch.stats.failed, "text-sky-300"],
                  ["Принято", batch.stats.approved, "text-emerald-300"],
                  ["Брак", batch.stats.defect, "text-red-300"],
                ].map(([l, v, c]) => (
                  <div key={l as string} className="card-flat py-3">
                    <div className={cx("font-display text-2xl font-semibold tabular-nums", c as string)}>{v}</div>
                    <div className="label !text-[0.65rem]">{l}</div>
                  </div>
                ))}
                <div className="col-span-3 flex items-center justify-center gap-2 text-xs text-slate-400">
                  <CheckCircle2 size={14} className="text-emerald-300" /> на проверке: <b className="text-amber-200">{batch.stats.review}</b> · в очереди: {batch.stats.queued + batch.stats.generating}
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="card p-4">
            <h2 className="font-display text-2xl font-semibold">Все партии</h2>
            <p className="mt-1 text-sm text-slate-400">
              {allStats.total} композиций · суммарный эфир по готовым файлам {fmtClock(allStats.allDurationSec)} ({fmtHuman(allStats.allDurationSec)}) · принятых {allStats.approved}
            </p>
          </div>
        )}

        <TrackBrowser
          tracks={tracks}
          mode="batch"
          loading={loading}
          empty={
            <div className="flex flex-col items-center gap-3">
              <span>В этом списке пока нет треков.</span>
              <button className="btn btn-primary" onClick={onNewBatch}><Plus size={16} /> Создать партию</button>
            </div>
          }
        />
      </section>

      {confirmDel && batch ? (
        <Modal
          title={`Удалить партию ${batch.number}?`}
          width="max-w-md"
          onClose={() => setConfirmDel(false)}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmDel(false)}>Отмена</button>
              <button
                className="btn btn-danger"
                onClick={async () => {
                  await onDelete(batch.id, delFiles);
                  setConfirmDel(false);
                  setDelFiles(false);
                }}
              >
                <Trash2 size={15} /> Удалить
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Из базы будут удалены {batch.stats.total} композиций партии, включая оценки. Коды LF-#### освободятся только для новых партий (нумерация не откатывается).
          </p>
          <label className="mt-4 flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={delFiles} onChange={(e) => setDelFiles(e.target.checked)} />
            Удалить также каталог с файлами на диске
          </label>
        </Modal>
      ) : null}
    </div>
  );
}
