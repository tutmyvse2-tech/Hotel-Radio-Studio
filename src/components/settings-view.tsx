"use client";

import { CheckCircle2, FolderOpen, LogIn, RefreshCw, Save, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { STYLES, type StyleId } from "@/lib/catalog";
import type { AppSettings, EngineInfo, FmusicAccount, StateDTO } from "@/lib/types";
import { api } from "./api";
import { FolderPicker } from "./folder-picker";
import { Field, Spinner, copyText, useToast } from "./ui";

export function SettingsView({
  state, onSave, onCreditsChange,
}: {
  state: StateDTO;
  onSave: (patch: Partial<AppSettings>) => Promise<void>;
  onCreditsChange: (c: number | null) => void;
}) {
  const toast = useToast();
  // Несохранённые правки храним как наложение на настройки с сервера:
  // форма всегда актуальна, setState в эффекте не нужен.
  const [patch, setPatch] = useState<Partial<AppSettings>>({});
  const view: AppSettings = { ...state.settings, ...patch };
  const dirty = Object.keys(patch).length > 0;
  const [picker, setPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [account, setAccount] = useState<FmusicAccount | null>(null);
  const [engine, setEngine] = useState<EngineInfo>(state.engine);

  const set = <K extends keyof AppSettings>(k: K, v: AppSettings[K]) => {
    setPatch((p) => ({ ...p, [k]: v }));
  };

  const save = async (extra?: Partial<AppSettings>) => {
    setSaving(true);
    try {
      await onSave(extra ?? view);
      setPatch({});
      toast("Настройки сохранены");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось сохранить", "err");
    } finally {
      setSaving(false);
    }
  };

  const check = async () => {
    setChecking(true);
    try {
      const res = await api<{ engine: EngineInfo; account: FmusicAccount | null }>("/api/fmusic");
      setEngine(res.engine);
      setAccount(res.account);
      if (res.account?.credits != null) onCreditsChange(res.account.credits);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Ошибка проверки", "err");
    } finally {
      setChecking(false);
    }
  };

  const login = async () => {
    try {
      await api("/api/fmusic", { method: "POST", json: { action: "login" } });
      toast("Окно входа Google открыто на компьютере с сервером. После входа нажмите «Проверить».", "info");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось запустить вход", "err");
    }
  };

  const shareSum = Object.values(view.styleShares).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="card flex flex-col gap-4 p-5">
        <h3 className="font-display text-xl font-semibold">Хранилище</h3>
        <Field label="Корневая папка для партий" hint="Каждая новая партия создаёт внутри отдельный каталог B###_дата_время, а плейлисты пишутся в подпапку playlists.">
          <div className="flex gap-2">
            <input className="input mono" value={view.rootDir} onChange={(e) => set("rootDir", e.target.value)} />
            <button className="btn" onClick={() => setPicker(true)}><FolderOpen size={15} /> Выбрать…</button>
          </div>
        </Field>
        <Field label="Формат аудио" hint="WAV ≈ 30 МБ на трек (2000 треков ≈ 60 ГБ), M4A ≈ 3 МБ. «both» сохраняет оба файла.">
          <select className="select" value={view.format} onChange={(e) => set("format", e.target.value as AppSettings["format"])}>
            <option value="wav">WAV — без потерь (мастер)</option>
            <option value="m4a">M4A — компактный</option>
            <option value="both">WAV + M4A</option>
          </select>
        </Field>
        <p className="rounded-xl bg-black/25 p-3 text-xs leading-relaxed text-slate-400">
          Имя файла несёт признаки трека:{" "}
          <span className="mono text-amber-100/90">LF-0007__lounge__lobby__evening__velvet-hour.wav</span> — код, стиль, зона, время суток, название.
          Рядом пишется <span className="mono">.meta.json</span> (все признаки и промпт), а в каталоге партии — <span className="mono">batch.json</span>,{" "}
          <span className="mono">prompts.txt</span> и <span className="mono">prompts.csv</span>.
        </p>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl font-semibold">Движок Flow Music (fmusic CLI)</h3>
          <span className={`chip ${engine.mode === "fmusic" && engine.available ? "border-emerald-400/40 text-emerald-300" : "border-amber-300/40 text-amber-200"}`}>
            {engine.mode === "fmusic" && engine.available ? <CheckCircle2 size={12} /> : <TriangleAlert size={12} />}
            {engine.mode === "fmusic" && engine.available ? `fmusic ${engine.version ?? ""}` : engine.mode === "demo" ? "демо-режим" : "fmusic не найден"}
          </span>
        </div>
        {engine.reason && !(engine.mode === "fmusic" && engine.available) ? <p className="text-xs text-amber-200/80">{engine.reason}</p> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Режим">
            <select className="select" value={view.engine} onChange={(e) => set("engine", e.target.value as AppSettings["engine"])}>
              <option value="auto">Авто (fmusic, иначе демо)</option>
              <option value="fmusic">Только fmusic</option>
              <option value="demo">Демо (синтез без кредитов)</option>
            </select>
          </Field>
          <Field label="Команда" hint="Например: fmusic · flowmusic · uvx --from flowmusic-cli fmusic">
            <input className="input mono" value={view.fmusicCommand} onChange={(e) => set("fmusicCommand", e.target.value)} />
          </Field>
          <Field label="Профиль аккаунта" hint="--profile, пусто = default">
            <input className="input" value={view.profile} onChange={(e) => set("profile", e.target.value)} />
          </Field>
          <Field label="Модель" hint="пусто = по умолчанию (Lyria 4). См. fmusic models">
            <input className="input" value={view.model} onChange={(e) => set("model", e.target.value)} placeholder="Lyria 4 / Lyria 3.5" />
          </Field>
          <Field label="Параллельных генераций" hint="1–6. Не злоупотребляйте: условия Flow Music запрещают спам.">
            <input type="number" min={1} max={6} className="input" value={view.concurrency} onChange={(e) => set("concurrency", Number(e.target.value))} />
          </Field>
          <Field label="Таймаут одной генерации, сек">
            <input type="number" min={60} className="input" value={view.timeoutSec} onChange={(e) => set("timeoutSec", Number(e.target.value))} />
          </Field>
          <Field label="Повторов при сетевой ошибке">
            <input type="number" min={0} max={5} className="input" value={view.maxRetries} onChange={(e) => set("maxRetries", Number(e.target.value))} />
          </Field>
          <label className="flex cursor-pointer items-center gap-2 self-end pb-2 text-sm" title="--direct: промпт уходит модели как есть, без LLM-продюсера; название трека задаётся через --title">
            <input type="checkbox" checked={view.direct} onChange={(e) => set("direct", e.target.checked)} />
            Режим --direct (промпт «как есть»)
          </label>
        </div>
        <div className="card-flat flex flex-wrap items-center gap-2 p-3 text-sm">
          <button className="btn btn-sm" onClick={check} disabled={checking}>
            {checking ? <Spinner size={14} /> : <RefreshCw size={14} />} Проверить аккаунт
          </button>
          <button className="btn btn-sm" onClick={login}><LogIn size={14} /> Войти через Google</button>
          {account ? (
            account.ok ? (
              <span className="text-emerald-300">
                {account.email} · {account.tier ?? "—"} · кредитов: <b>{account.credits?.toLocaleString("ru-RU") ?? "—"}</b>
              </span>
            ) : (
              <span className="text-red-300">{account.error}</span>
            )
          ) : (
            <span className="text-slate-500">аккаунт не проверен</span>
          )}
        </div>
        <div className="rounded-xl bg-black/30 p-3 text-xs leading-relaxed text-slate-400">
          <div className="mb-1 font-semibold text-slate-300">Установка flowmusic-cli (один раз):</div>
          {["uv tool install flowmusic-cli", "fmusic auth login", "fmusic credits"].map((c) => (
            <div key={c} className="mono flex items-center justify-between gap-2 py-0.5">
              <span className="text-amber-100/90">$ {c}</span>
              <button className="text-slate-500 hover:text-white" onClick={async () => toast((await copyText(c)) ? "Скопировано" : "Не удалось", "ok")}>копировать</button>
            </div>
          ))}
        </div>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <h3 className="font-display text-xl font-semibold">План и кредиты</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Цель, композиций">
            <input type="number" className="input" value={view.targetTotal} onChange={(e) => set("targetTotal", Number(e.target.value))} />
          </Field>
          <Field label="Кредитов в месяц">
            <input type="number" className="input" value={view.creditsMonthly} onChange={(e) => set("creditsMonthly", Number(e.target.value))} />
          </Field>
          <Field label="Кредитов на трек" hint="уточняется по факту">
            <input type="number" step="0.5" className="input" value={view.creditsPerTrack} onChange={(e) => set("creditsPerTrack", Number(e.target.value))} />
          </Field>
          <Field label="Ожидаемый брак, %">
            <input type="number" className="input" value={Math.round(view.defectRate * 100)} onChange={(e) => set("defectRate", Number(e.target.value) / 100)} />
          </Field>
          <Field label="Средняя длина трека, сек" hint="для оценки до первой генерации">
            <input type="number" className="input" value={view.expectedDurationSec} onChange={(e) => set("expectedDurationSec", Number(e.target.value))} />
          </Field>
        </div>
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <h3 className="font-display text-xl font-semibold">Доли стилей в плане</h3>
        <p className="text-xs text-slate-500">Авто-режим партий добирает стили, отстающие от квоты. Значения нормируются к 100%.</p>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {STYLES.map((s) => {
            const v = view.styleShares[s.id as StyleId] ?? 0;
            return (
              <div key={s.id}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.ru}</span>
                  <span className="tabular-nums text-slate-300">{Math.round((v / shareSum) * 100)}% · {Math.round((view.targetTotal * v) / shareSum)}</span>
                </div>
                <input type="range" className="w-full" min={0} max={0.4} step={0.01} value={v} onChange={(e) => set("styleShares", { ...view.styleShares, [s.id]: Number(e.target.value) })} />
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 xl:col-span-2">
        {dirty ? <span className="text-sm text-amber-200">есть несохранённые изменения</span> : null}
        <button className="btn btn-primary !h-11 !px-6" disabled={!dirty || saving} onClick={() => save()}>
          {saving ? <Spinner /> : <Save size={16} />} Сохранить настройки
        </button>
      </div>

      {picker ? (
        <FolderPicker
          initial={view.rootDir}
          onClose={() => setPicker(false)}
          onSelect={(dir) => {
            setPicker(false);
            set("rootDir", dir);
          }}
        />
      ) : null}
    </div>
  );
}
