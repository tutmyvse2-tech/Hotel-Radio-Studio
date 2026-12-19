"use client";

import { Download, FileDown, ListMusic, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { DAYPARTS, STYLES, ZONES } from "@/lib/catalog";
import { fmtHuman } from "@/lib/format";
import type { TrackDTO } from "@/lib/types";
import { api } from "./api";
import { Spinner, Stars, useToast } from "./ui";
import { TrackBrowser } from "./track-table";

function Tile({
  label, color, count, durationSec, query,
}: {
  label: string;
  color?: string;
  count: number;
  durationSec: number;
  query: string;
}) {
  return (
    <div className="card-flat flex flex-col gap-2 p-3.5" style={color ? { borderColor: `${color}44` } : undefined}>
      <div className="flex items-center gap-2 font-medium">
        {color ? <i className="h-2.5 w-2.5 rounded-full" style={{ background: color }} /> : null}
        {label}
      </div>
      <div className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-semibold tabular-nums">{count}</span>
        <span className="text-xs text-slate-400">≈ {fmtHuman(durationSec)}</span>
      </div>
      <div className="flex gap-1.5">
        <a className={`btn btn-sm flex-1 ${count ? "" : "pointer-events-none opacity-40"}`} href={`/api/export?format=m3u&${query}`} download>
          <ListMusic size={13} /> M3U
        </a>
        <a className={`btn btn-sm flex-1 ${count ? "" : "pointer-events-none opacity-40"}`} href={`/api/export?format=csv&${query}`} download>
          <FileDown size={13} /> CSV
        </a>
      </div>
    </div>
  );
}

export function LibraryView({ tracks, loading, rootDir }: { tracks: TrackDTO[]; loading: boolean; rootDir: string }) {
  const toast = useToast();
  const [minRating, setMinRating] = useState(3);
  const [saving, setSaving] = useState(false);

  const pool = useMemo(() => tracks.filter((t) => (t.rating ?? 0) >= minRating && t.hasFile), [tracks, minRating]);
  const agg = (pred: (t: TrackDTO) => boolean) => {
    const rows = pool.filter(pred);
    return { count: rows.length, durationSec: rows.reduce((a, t) => a + (t.durationSec ?? 0), 0) };
  };
  const total = agg(() => true);

  const writeAll = async () => {
    setSaving(true);
    try {
      const res = await api<{ dir: string; written: unknown[]; total: number }>("/api/export", { method: "POST", json: { minRating } });
      toast(`Записано плейлистов: ${res.written.length} → ${res.dir}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось записать плейлисты", "err");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold">База композиций и плейлисты</h2>
            <p className="mt-1 text-sm text-slate-400">
              В базе <b className="text-slate-200">{tracks.length}</b> принятых треков · в плейлисты попадут {total.count} (≈ {fmtHuman(total.durationSec)}) с оценкой не ниже выбранной.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm text-slate-300">
              Минимальная оценка:
              <Stars value={minRating} onChange={setMinRating} size={18} />
            </div>
            <button className="btn btn-primary" onClick={writeAll} disabled={saving || !total.count} title={`${rootDir}/playlists`}>
              {saving ? <Spinner /> : <Save size={16} />} Записать все плейлисты в папку
            </button>
            <a className="btn" href={`/api/export?format=m3u&minRating=${minRating}`} download>
              <Download size={16} /> Вся библиотека M3U
            </a>
          </div>
        </div>

        <div className="mt-5">
          <div className="label mb-2">По стилям</div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {STYLES.map((s) => {
              const a = agg((t) => t.style === s.id);
              return <Tile key={s.id} label={s.ru} color={s.color} {...a} query={`style=${s.id}&minRating=${minRating}`} />;
            })}
          </div>
        </div>
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <div>
            <div className="label mb-2">По зонам отеля</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {ZONES.map((z) => {
                const a = agg((t) => t.zone === z.id);
                return <Tile key={z.id} label={`${z.emoji} ${z.ru}`} color={z.color} {...a} query={`zone=${z.id}&minRating=${minRating}`} />;
              })}
            </div>
          </div>
          <div>
            <div className="label mb-2">По времени суток</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {DAYPARTS.map((d) => {
                const a = agg((t) => t.daypart === d.id);
                return <Tile key={d.id} label={`${d.emoji} ${d.ru}`} {...a} query={`daypart=${d.id}&minRating=${minRating}`} />;
              })}
            </div>
          </div>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          Плейлисты M3U8 содержат абсолютные пути к файлам — их можно сразу загрузить в AzuraCast / Icecast / любой плеер. При записи в папку создаются
          также списки «зона × время суток» (<span className="mono">slot_lobby_evening.m3u8</span>) и <span className="mono">library.csv</span>.
        </p>
      </div>

      <TrackBrowser
        tracks={tracks}
        mode="library"
        loading={loading}
        empty="В базе пока нет принятых треков. Поставьте оценку 1–5 при проверке — трек попадёт сюда автоматически."
      />
    </div>
  );
}
