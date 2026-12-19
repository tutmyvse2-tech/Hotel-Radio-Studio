"use client";

import { AlertTriangle, Check, Copy, RefreshCw, Save, Sparkles, Terminal } from "lucide-react";
import { useMemo, useState } from "react";
import {
  bassRu, daypartRu, defectRu, drumsRu, leadRu, styleRu, subgenreRu, zoneRu,
} from "@/lib/catalog";
import { fmtBytes, fmtDate, fmtDuration } from "@/lib/format";
import { lintPrompt } from "@/lib/promptgen";
import type { TrackDTO } from "@/lib/types";
import { cliCommand, useActions } from "./actions";
import { Modal, SlotChips, StatusPill, StyleChip, copyText, cx, useToast } from "./ui";

export function TrackDetail({
  track, onClose, onSave,
}: {
  track: TrackDTO;
  onClose: () => void;
  onSave: (t: TrackDTO, patch: { prompt?: string; notes?: string }, regenerate: boolean) => Promise<void>;
}) {
  const a = useActions();
  const toast = useToast();
  const [prompt, setPrompt] = useState(track.prompt);
  const [notes, setNotes] = useState(track.notes ?? "");
  const lint = useMemo(() => lintPrompt(prompt, track.style), [prompt, track.style]);
  const changed = prompt !== track.prompt || notes !== (track.notes ?? "");

  const rows: [string, React.ReactNode][] = [
    ["Стиль / поджанр", <span key="s" className="flex items-center gap-2"><StyleChip id={track.style} /> {subgenreRu(track.subgenre)}</span>],
    ["Зона / слот", <SlotChips key="z" zone={track.zone} daypart={track.daypart} />],
    ["Темп / лад", `${track.bpm} BPM · ${track.keyName}`],
    ["Ведущий тембр", leadRu(track.lead)],
    ["Ударные", drumsRu(track.drums)],
    ["Бас", bassRu(track.bass)],
    ["Вокал", track.vocal ? "да (whisper-soft, tucked back)" : "инструментал"],
    ["Энергия", `${track.energy} из 5`],
    ["Идентификатор", `${styleRu(track.style)} / ${zoneRu(track.zone)} / ${daypartRu(track.daypart)}`],
    ["Длительность", fmtDuration(track.durationSec)],
    ["Файл", track.filePath ? `${track.fileName} · ${fmtBytes(track.fileSize)}` : "—"],
    ["Создан / готов", `${fmtDate(track.createdAt)} / ${fmtDate(track.generatedAt)}`],
    ["Попыток", `${track.attempts}${track.promptLevel ? ` · усиление чистоты: ур. ${track.promptLevel}` : ""}`],
  ];

  return (
    <Modal
      width="max-w-4xl"
      onClose={onClose}
      title={
        <span className="flex flex-wrap items-center gap-3">
          <span className="mono text-base text-amber-200">{track.code}</span>
          {track.title}
          <StatusPill status={track.status} />
        </span>
      }
      footer={
        <>
          <button className="btn" onClick={async () => toast((await copyText(prompt)) ? "Промпт скопирован" : "Не удалось", "ok")}><Copy size={15} /> Копировать промпт</button>
          <button className="btn" onClick={async () => toast((await copyText(cliCommand({ ...track, prompt }, a.settings))) ? "Команда fmusic скопирована" : "Не удалось", "ok")}><Terminal size={15} /> Команда fmusic</button>
          <button className="btn" disabled={!changed} onClick={() => onSave(track, { prompt, notes }, false)}><Save size={15} /> Сохранить</button>
          <button className="btn btn-primary" onClick={() => onSave(track, { prompt, notes }, true)}><RefreshCw size={15} /> Сохранить и перегенерировать</button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-[1fr_1.4fr]">
        <dl className="flex flex-col gap-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[120px_1fr] gap-2 border-b border-white/5 pb-2">
              <dt className="text-xs uppercase tracking-wide text-slate-500">{k}</dt>
              <dd className="min-w-0 break-words">{v}</dd>
            </div>
          ))}
          {track.status === "defect" ? <div className="text-red-300">Брак: {defectRu(track.defectReason) || "—"}</div> : null}
          {track.error ? <div className="text-orange-300">Ошибка: {track.error}</div> : null}
        </dl>

        <div className="flex flex-col gap-3">
          <div>
            <div className="label mb-1.5">Промпт для Flow Music</div>
            <textarea className="textarea mono !text-[0.78rem] leading-relaxed" rows={11} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {lint.map((l, i) => (
                <span key={i} className={cx("chip", l.level === "error" && "border-red-400/40 text-red-300", l.level === "warn" && "border-amber-300/40 text-amber-200", l.level === "ok" && "border-emerald-400/30 text-emerald-300")}>
                  {l.level === "ok" ? <Check size={11} /> : <AlertTriangle size={11} />} {l.text}
                </span>
              ))}
            </div>
            <button
              className="btn btn-sm mt-3"
              onClick={() => {
                a.regenerate(track, true);
                onClose();
              }}
            >
              <Sparkles size={14} /> Перегенерировать чище (без кика → без ударных)
            </button>
          </div>
          <div>
            <div className="label mb-1.5">Заметки к прослушиванию</div>
            <textarea className="textarea" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Например: хрип на 1:12, слишком громкий хэт…" />
          </div>
        </div>
      </div>
    </Modal>
  );
}
