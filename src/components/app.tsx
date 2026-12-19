"use client";

import { AudioLines, CircleAlert, FlaskConical, LayoutDashboard, Layers, Library, Plus, Settings as SettingsIcon, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppSettings, FmusicAccount, StateDTO, TrackDTO } from "@/lib/types";
import { ActionsCtx, type Actions } from "./actions";
import { api } from "./api";
import { BatchesView, type BatchAction } from "./batches-view";
import { LibraryView } from "./library-view";
import { NewBatchModal } from "./new-batch";
import { Overview } from "./overview";
import { PlayerBar, PlayerProvider, usePlayer } from "./player";
import { SettingsView } from "./settings-view";
import { TrackDetail } from "./track-detail";
import { Spinner, ToastProvider, cx, copyText, useToast } from "./ui";

type Tab = "overview" | "batches" | "library" | "settings";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "overview", label: "Обзор", icon: <LayoutDashboard size={16} /> },
  { id: "batches", label: "Партии и проверка", icon: <Layers size={16} /> },
  { id: "library", label: "База и плейлисты", icon: <Library size={16} /> },
  { id: "settings", label: "Настройки", icon: <SettingsIcon size={16} /> },
];

export default function App() {
  return (
    <ToastProvider>
      <PlayerProvider>
        <Shell />
      </PlayerProvider>
    </ToastProvider>
  );
}

function Shell() {
  const toast = useToast();
  const player = usePlayer();
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  const [state, setState] = useState<StateDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [selectedBatch, setSelectedBatch] = useState<number | null>(null);
  const [tracks, setTracks] = useState<TrackDTO[]>([]);
  // срез, к которому относятся данные в tracks — из него выводится и «загружается», и видимость
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [detail, setDetail] = useState<TrackDTO | null>(null);
  const [account, setAccount] = useState<FmusicAccount | null>(null);
  const initialized = useRef(false);

  const tabRef = useRef(tab);
  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const scopeKey = tab === "library" ? "library" : tab === "batches" ? `batch:${selectedBatch ?? "all"}` : null;
  const loadingTracks = loadedScope !== scopeKey;

  const loadState = useCallback(async () => {
    const s = await api<StateDTO>("/api/state");
    setState(s);
    setError(null);
    return s;
  }, []);

  const scopeRef = useRef(scopeKey);
  useEffect(() => {
    scopeRef.current = scopeKey;
  }, [scopeKey]);

  const loadTracks = useCallback(async () => {
    if (!scopeKey) return;
    const url = scopeKey === "library" ? "/api/tracks?scope=library" : selectedBatch ? `/api/tracks?batchId=${selectedBatch}` : "/api/tracks";
    const res = await api<{ tracks: TrackDTO[] }>(url);
    if (scopeRef.current !== scopeKey) return; // область уже сменилась — ответ устарел
    setTracks(res.tracks);
    setLoadedScope(scopeKey);
  }, [scopeKey, selectedBatch]);

  const loadTracksRef = useRef(loadTracks);
  useEffect(() => {
    loadTracksRef.current = loadTracks;
  }, [loadTracks]);

  const refresh = useCallback(async () => {
    try {
      await Promise.all([loadState(), loadTracksRef.current()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    }
  }, [loadState]);

  // Опрос: быстро при активной генерации, редко — в покое.
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      let delay = 8000;
      try {
        const s = await loadState();
        await loadTracksRef.current();
        delay = s.active ? 2500 : 15000;
        if (!initialized.current) {
          initialized.current = true;
          if (s.batches.length) {
            setTab("batches");
            setSelectedBatch(s.batches[0].id);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Ошибка загрузки");
      }
      if (alive) timer = setTimeout(run, delay);
    };
    void run();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [loadState]);

  // Смена области (партия / библиотека) — перезагрузка списка.
  // Старые данные не чистим: они относятся к прежнему срезу и просто не показываются
  // (см. visibleTracks), а «загружается» выводится из loadedScope !== scopeKey.
  useEffect(() => {
    if (!scopeKey) return;
    loadTracks().catch((e) => setError(e instanceof Error ? e.message : "Ошибка загрузки"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  const engineKey = state ? `${state.engine.mode}:${state.engine.available}` : "";
  // Кредиты подтягиваем, когда движок Flow Music доступен. setState — после await,
  // чтобы не было каскадного рендера прямо из тела эффекта.
  useEffect(() => {
    if (engineKey !== "fmusic:true") return;
    let alive = true;
    void (async () => {
      try {
        const res = await api<{ account: FmusicAccount | null }>("/api/fmusic");
        if (alive) setAccount(res.account);
      } catch {
        /* не критично: кредиты просто не показываем */
      }
    })();
    return () => {
      alive = false;
    };
  }, [engineKey]);

  const credits = account?.ok ? (account.credits ?? null) : null;

  /* ---------- действия над треками ---------- */
  const applyTrack = useCallback((t: TrackDTO) => {
    setTracks((prev) => (tabRef.current === "library" && t.status !== "approved" ? prev.filter((x) => x.id !== t.id) : prev.map((x) => (x.id === t.id ? t : x))));
  }, []);

  const patchTrack = useCallback(
    async (t: TrackDTO, body: Record<string, unknown>, optimistic?: Partial<TrackDTO>) => {
      if (optimistic) applyTrack({ ...t, ...optimistic });
      try {
        const res = await api<{ track: TrackDTO }>(`/api/tracks/${t.id}`, { method: "PATCH", json: body });
        applyTrack(res.track);
        void loadState();
        return res.track;
      } catch (e) {
        toast(e instanceof Error ? e.message : "Ошибка", "err");
        void refresh();
        return null;
      }
    },
    [applyTrack, loadState, refresh, toast],
  );

  const actions = useMemo<Actions>(() => {
    const advanceIfCurrent = (t: TrackDTO) => {
      const p = playerRef.current;
      if (p.current?.id === t.id && p.autoNext) p.next();
    };
    return {
      settings: state?.settings ?? null,
      rate: (t, n) => {
        void patchTrack(t, { action: "rate", rating: n }, { status: "approved", rating: n, defectReason: null });
        advanceIfCurrent(t);
      },
      defect: (t, reason) => {
        void patchTrack(t, { action: "defect", reason }, { status: "defect", rating: null, defectReason: reason });
        toast(`${t.code}: брак отмечен`, "info");
        advanceIfCurrent(t);
      },
      unreview: (t) => void patchTrack(t, { action: "unreview" }, { status: "review", rating: null, defectReason: null }),
      regenerate: async (t, clean) => {
        if (t.status === "approved" && !window.confirm(`${t.code} принят (оценка ${t.rating}). Перегенерировать и заменить файл?`)) return;
        const res = await patchTrack(t, { action: "regenerate", clean });
        if (res) toast(clean ? `${t.code}: в очереди, промпт усилен по чистоте` : `${t.code}: поставлен в очередь`);
        void refresh();
      },
      remove: async (t) => {
        if (!window.confirm(`Удалить ${t.code} «${t.title}» и его файлы?`)) return;
        try {
          await api(`/api/tracks/${t.id}`, { method: "DELETE" });
          setTracks((prev) => prev.filter((x) => x.id !== t.id));
          void loadState();
          toast(`${t.code} удалён`);
        } catch (e) {
          toast(e instanceof Error ? e.message : "Не удалось удалить", "err");
        }
      },
      reveal: async (t) => {
        try {
          const res = await api<{ ok: boolean; path: string }>(`/api/tracks/${t.id}`, { method: "PATCH", json: { action: "reveal" } });
          if (res.ok) toast("Открыто в файловом менеджере");
          else {
            await copyText(res.path);
            toast("Не удалось открыть проводник — путь к файлу скопирован", "info");
          }
        } catch (e) {
          toast(e instanceof Error ? e.message : "Файла нет", "err");
        }
      },
      openDetail: (t) => setDetail(t),
    };
  }, [state?.settings, patchTrack, refresh, toast, loadState]);

  /* ---------- партии / настройки ---------- */
  const saveSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const res = await api<{ settings: AppSettings; engine: StateDTO["engine"] }>("/api/settings", { method: "PUT", json: patch });
    setState((s) => (s ? { ...s, settings: res.settings, engine: res.engine } : s));
  }, []);

  const batchAction = useCallback(
    async (id: number, action: BatchAction) => {
      try {
        const res = await api<{ retried?: number; removed?: number }>(`/api/batches/${id}`, { method: "PATCH", json: { action } });
        if (action === "retry") toast(`В очередь возвращено: ${res.retried ?? 0}`);
        if (action === "purge-defects") toast(`Удалено файлов брака: ${res.removed ?? 0}`);
        if (action === "pause") toast("Партия на паузе (текущие генерации завершатся)", "info");
        if (action === "resume") toast("Генерация продолжена");
        await refresh();
      } catch (e) {
        toast(e instanceof Error ? e.message : "Ошибка", "err");
      }
    },
    [refresh, toast],
  );

  const deleteBatch = useCallback(
    async (id: number, files: boolean) => {
      try {
        await api(`/api/batches/${id}?files=${files ? 1 : 0}`, { method: "DELETE" });
        setSelectedBatch(null);
        toast("Партия удалена");
        await refresh();
      } catch (e) {
        toast(e instanceof Error ? e.message : "Не удалось удалить", "err");
      }
    },
    [refresh, toast],
  );

  const saveDetail = useCallback(
    async (t: TrackDTO, patch: { prompt?: string; notes?: string }, regenerate: boolean) => {
      const res = await patchTrack(t, { action: "edit", ...patch });
      if (!res) return;
      if (regenerate) {
        await patchTrack(res, { action: "regenerate", clean: false });
        toast(`${t.code}: промпт сохранён, трек в очереди`);
      } else {
        toast("Сохранено");
      }
      setDetail(null);
      void refresh();
    },
    [patchTrack, refresh, toast],
  );

  /* ---------- рендер ---------- */
  // Показываем данные только того среза, который загружен сейчас: при переключении
  // партии список не мигает старыми строками.
  const visibleTracks = loadedScope === scopeKey ? tracks : [];
  const engine = state?.engine;
  const generating = state ? state.totals.generating : 0;
  const queued = state ? state.totals.queued : 0;
  const reviewCount = state?.totals.review ?? 0;

  return (
    <div className="min-h-screen pb-60">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090c13]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-amber-200 to-amber-500 text-[#1b1405] shadow-lg shadow-amber-500/20">
              <AudioLines size={22} />
            </div>
            <div>
              <div className="font-display text-xl font-semibold leading-none">Hotel Radio Studio</div>
              <div className="mt-1 text-[0.7rem] uppercase tracking-[0.16em] text-slate-400">lounge · chillout · ambient · lofi</div>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.03] p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={cx(
                  "flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition",
                  tab === t.id ? "bg-amber-300/15 text-amber-100 shadow-inner" : "text-slate-400 hover:bg-white/5 hover:text-white",
                )}
              >
                {t.icon}
                {t.label}
                {t.id === "batches" && reviewCount > 0 ? <span className="rounded-full bg-amber-300 px-1.5 text-[0.65rem] font-bold text-[#1b1405]">{reviewCount}</span> : null}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            {engine ? (
              engine.mode === "fmusic" && engine.available ? (
                <span className="chip border-emerald-400/40 bg-emerald-400/10 text-emerald-200" title={account?.email ?? undefined}>
                  <Zap size={12} /> Flow Music CLI
                  {credits != null ? <b className="ml-1 tabular-nums">{credits.toLocaleString("ru-RU")} кр.</b> : null}
                </span>
              ) : engine.mode === "fmusic" ? (
                <span className="chip border-red-400/40 bg-red-400/10 text-red-200" title={engine.reason ?? ""}>
                  <CircleAlert size={12} /> fmusic не найден
                </span>
              ) : (
                <button className="chip border-amber-300/40 bg-amber-300/10 text-amber-100" title={engine.reason ?? "Треки синтезируются локально, кредиты не тратятся"} onClick={() => setTab("settings")}>
                  <FlaskConical size={12} /> Демо-режим{!engine.available ? " · fmusic не найден" : ""}
                </button>
              )
            ) : null}
            <button className="btn btn-primary" onClick={() => setShowNew(true)} disabled={!state}>
              <Plus size={16} /> Новая партия
            </button>
          </div>
        </div>
        {state?.active ? (
          <div className="shimmer h-0.5 w-full" />
        ) : null}
      </header>

      {state?.active ? (
        <div className="mx-auto mt-3 flex max-w-[1560px] items-center gap-2 px-4 text-sm text-sky-200">
          <Spinner size={14} /> Идёт генерация: в работе {generating}, в очереди {queued}. Готовые треки появляются в списке автоматически — можно слушать и оценивать, не дожидаясь конца партии.
        </div>
      ) : null}

      <main className="mx-auto mt-5 max-w-[1560px] px-4">
        {error && !state ? (
          <div className="card mx-auto mt-16 max-w-lg p-6 text-center">
            <CircleAlert className="mx-auto mb-2 text-red-300" />
            <div className="font-semibold">Не удалось загрузить данные</div>
            <div className="mt-1 text-sm text-slate-400">{error}</div>
            <button className="btn mt-4" onClick={() => void refresh()}>Повторить</button>
          </div>
        ) : !state ? (
          <div className="grid h-64 place-items-center text-slate-400"><Spinner size={26} /></div>
        ) : (
          <ActionsCtx.Provider value={actions}>
            {tab === "overview" ? <Overview state={state} credits={credits} onNewBatch={() => setShowNew(true)} /> : null}
            {tab === "batches" ? (
              <BatchesView
                state={state}
                tracks={visibleTracks}
                loading={loadingTracks}
                selectedId={selectedBatch}
                onSelect={setSelectedBatch}
                onNewBatch={() => setShowNew(true)}
                onAction={batchAction}
                onDelete={deleteBatch}
              />
            ) : null}
            {tab === "library" ? <LibraryView tracks={visibleTracks} loading={loadingTracks} rootDir={state.settings.rootDir} /> : null}
            {tab === "settings" ? <SettingsView state={state} onSave={saveSettings} onCreditsChange={(c) => setAccount((a) => ({ ...(a ?? { ok: true }), ok: true, credits: c }))} /> : null}

            {detail ? (
              <TrackDetail track={visibleTracks.find((x) => x.id === detail.id) ?? detail} onClose={() => setDetail(null)} onSave={saveDetail} />
            ) : null}
          </ActionsCtx.Provider>
        )}
      </main>

      {showNew && state ? (
        <NewBatchModal
          settings={state.settings}
          credits={credits}
          avgDuration={state.totals.avgDurationSec}
          engineMode={state.engine.mode}
          onClose={() => setShowNew(false)}
          onSettingsChange={saveSettings}
          onCreated={(b) => {
            setShowNew(false);
            setTab("batches");
            setSelectedBatch(b.id);
            void refresh();
          }}
        />
      ) : null}

      <ActionsCtx.Provider value={actions}>
        <PlayerBar />
      </ActionsCtx.Provider>
    </div>
  );
}
