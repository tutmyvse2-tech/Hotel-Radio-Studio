"use client";

import { CheckCircle2, Clock, Coins, Disc3, Layers, Music2, Plus, Target, TriangleAlert } from "lucide-react";
import { DAYPARTS, STYLES, ZONES } from "@/lib/catalog";
import { fmtClock, fmtDuration, fmtHuman } from "@/lib/format";
import type { StateDTO } from "@/lib/types";
import { ProgressBar, cx } from "./ui";

function Kpi({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="card flex flex-col gap-1 p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <span className={tone ?? "text-amber-300"}>{icon}</span>
        {label}
      </div>
      <div className="font-display text-3xl font-semibold tabular-nums">{value}</div>
      {sub ? <div className="text-xs text-slate-400">{sub}</div> : null}
    </div>
  );
}

export function Overview({ state, credits, onNewBatch }: { state: StateDTO; credits: number | null; onNewBatch: () => void }) {
  const { totals, settings } = state;
  const target = settings.targetTotal;
  const planned = totals.total - totals.defect - totals.failed;
  const reviewed = totals.approved + totals.defect;
  const observedDefect = reviewed >= 10 ? totals.defect / reviewed : settings.defectRate;
  const costPer = totals.creditsTracks > 0 ? totals.creditsSpent / totals.creditsTracks : settings.creditsPerTrack;
  const remaining = Math.max(0, target - totals.approved);
  const gens = Math.ceil(remaining / Math.max(0.05, 1 - observedDefect));
  const creditsNeeded = Math.round(gens * costPer);
  const months = settings.creditsMonthly > 0 ? creditsNeeded / settings.creditsMonthly : 0;
  const shareSum = Object.values(settings.styleShares).reduce((a, b) => a + b, 0) || 1;
  const maxCell = Math.max(1, ...Object.values(totals.cells).map((c) => c.all));
  const avg = totals.avgDurationSec ?? settings.expectedDurationSec;
  const airTarget = target * avg;

  return (
    <div className="flex flex-col gap-5">
      <div className="card relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-amber-300/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="label">План эфира</div>
            <div className="font-display mt-1 text-4xl font-semibold">
              {totals.approved.toLocaleString("ru-RU")} <span className="text-2xl text-slate-500">/ {target.toLocaleString("ru-RU")}</span>
            </div>
            <div className="mt-1 text-sm text-slate-400">композиций принято в базу · эфир ≈ {fmtHuman(totals.approvedDurationSec)} из ≈ {fmtHuman(airTarget)}</div>
          </div>
          <button className="btn btn-primary !h-11 !px-5" onClick={onNewBatch}>
            <Plus size={18} /> Новая партия
          </button>
        </div>
        <div className="relative mt-5">
          <div className="relative h-3 overflow-hidden rounded-full bg-white/10">
            <div className="absolute inset-y-0 left-0 rounded-full bg-amber-300/30" style={{ width: `${Math.min(100, (planned / target) * 100)}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${Math.min(100, (totals.approved / target) * 100)}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-400" />принято {totals.approved}</span>
            <span><i className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-300/40" />в работе (всего без брака) {planned}</span>
            <span>осталось принять: <b className="text-slate-200">{remaining}</b></span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi icon={<Disc3 size={15} />} label="Сгенерировано" value={totals.total - totals.queued - totals.generating - totals.failed} sub={`в очереди ${totals.queued + totals.generating} · ошибок ${totals.failed}`} />
        <Kpi icon={<Music2 size={15} />} label="На проверке" value={totals.review} sub="ждут прослушивания и оценки" tone="text-sky-300" />
        <Kpi icon={<CheckCircle2 size={15} />} label="Принято" value={totals.approved} sub={`эфир ${fmtClock(totals.approvedDurationSec)}`} tone="text-emerald-300" />
        <Kpi icon={<TriangleAlert size={15} />} label="Брак" value={totals.defect} sub={reviewed ? `${Math.round((totals.defect / reviewed) * 100)}% от проверенных` : "пока нет данных"} tone="text-red-300" />
        <Kpi icon={<Clock size={15} />} label="Средний трек" value={totals.avgDurationSec ? fmtDuration(totals.avgDurationSec) : "—"} sub={totals.avgDurationSec ? "по фактической длительности" : `оценка ${fmtDuration(settings.expectedDurationSec)}`} tone="text-violet-300" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2 font-display text-lg font-semibold"><Layers size={18} className="text-amber-300" /> Стили: факт и квота плана</div>
          <div className="flex flex-col gap-3.5">
            {STYLES.map((s) => {
              const quota = Math.round((target * (settings.styleShares[s.id] ?? 0)) / shareSum);
              const st = totals.byStyle[s.id] ?? { total: 0, approved: 0, durationSec: 0 };
              return (
                <div key={s.id}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 font-medium">
                      <i className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                      {s.ru}
                      <span className="text-xs font-normal text-slate-500">{s.blurb}</span>
                    </span>
                    <span className="tabular-nums text-slate-300">
                      <b>{st.approved}</b> <span className="text-slate-500">/ {quota} · в работе {st.total}</span>
                    </span>
                  </div>
                  <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="absolute inset-y-0 left-0 rounded-full opacity-35" style={{ width: `${Math.min(100, (st.total / Math.max(1, quota)) * 100)}%`, background: s.color }} />
                    <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, (st.approved / Math.max(1, quota)) * 100)}%`, background: s.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card p-5">
          <div className="mb-4 flex items-center gap-2 font-display text-lg font-semibold"><Target size={18} className="text-amber-300" /> Покрытие: зона × время суток</div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-1.5 text-center text-xs">
              <thead>
                <tr>
                  <th />
                  {DAYPARTS.map((d) => (
                    <th key={d.id} className="pb-1 font-medium text-slate-400">{d.emoji}<div>{d.ru}</div></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ZONES.map((z) => (
                  <tr key={z.id}>
                    <td className="whitespace-nowrap pr-2 text-left font-medium text-slate-300">{z.emoji} {z.ru}</td>
                    {DAYPARTS.map((d) => {
                      const c = totals.cells[`${z.id}|${d.id}`] ?? { all: 0, approved: 0 };
                      return (
                        <td key={d.id} className="rounded-lg py-2.5" style={{ background: `rgba(232,181,99,${c.all ? 0.07 + (c.all / maxCell) * 0.45 : 0.03})`, border: "1px solid rgba(255,255,255,.06)" }} title={`${z.ru} · ${d.ru}: принято ${c.approved}, всего ${c.all}`}>
                          <div className={cx("text-base font-semibold tabular-nums", !c.all && "text-slate-600")}>{c.approved}</div>
                          <div className="text-[0.65rem] text-slate-400">из {c.all}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">Пустые ячейки автоматически получают приоритет при выборе «авто» в новой партии.</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center gap-2 font-display text-lg font-semibold"><Coins size={18} className="text-amber-300" /> Кредиты Flow Music</div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="card-flat p-3"><div className="label">Баланс аккаунта</div><div className="mt-1 text-xl font-semibold tabular-nums">{credits != null ? credits.toLocaleString("ru-RU") : "—"}</div></div>
            <div className="card-flat p-3"><div className="label">Подписка / мес.</div><div className="mt-1 text-xl font-semibold tabular-nums">{settings.creditsMonthly.toLocaleString("ru-RU")}</div></div>
            <div className="card-flat p-3"><div className="label">Цена трека</div><div className="mt-1 text-xl font-semibold tabular-nums">{costPer.toFixed(costPer % 1 ? 1 : 0)} <span className="text-xs font-normal text-slate-500">{totals.creditsTracks > 0 ? "по факту" : "оценка"}</span></div></div>
            <div className="card-flat p-3"><div className="label">Доля брака</div><div className="mt-1 text-xl font-semibold tabular-nums">{Math.round(observedDefect * 100)}% <span className="text-xs font-normal text-slate-500">{reviewed >= 10 ? "по факту" : "оценка"}</span></div></div>
          </div>
          <p className="mt-3 text-sm text-slate-300">
            До {target.toLocaleString("ru-RU")} принятых нужно ещё ≈ <b>{gens.toLocaleString("ru-RU")}</b> генераций ≈ <b>{creditsNeeded.toLocaleString("ru-RU")}</b> кредитов
            {settings.creditsMonthly ? <> — это около <b>{months.toFixed(1)}</b> мес. подписки</> : null}.
          </p>
          <ProgressBar className="mt-3" value={settings.creditsMonthly ? Math.min(1, creditsNeeded / settings.creditsMonthly) : 0} />
        </div>

        <div className="card p-5">
          <div className="mb-3 font-display text-lg font-semibold">Как работать с партиями</div>
          <ol className="space-y-2.5 text-sm text-slate-300">
            {[
              ["Партия 10–30", "выберите размер, стили/зоны или оставьте «авто» — квоты плана и пустые ячейки учтутся сами."],
              ["Проверьте промпты", "предпросмотр показывает код, имя, слот и отметку «чисто» по правилам скила; лишнее можно убрать."],
              ["Слушайте по кольцу", "плеер сам включает следующий трек и в конце списка возвращается к первому; скорость 0.5–3×."],
              ["Оценка 1–5 или брак", "оценка = принят в базу; брак с причиной → «перегенерировать чище» (без кика / без ударных)."],
              ["Плейлисты по стилям", "в «Библиотеке» — M3U/CSV по стилям, зонам и слотам, либо сразу в папку playlists."],
            ].map(([h, t], i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-amber-300/15 text-[0.7rem] font-bold text-amber-200">{i + 1}</span>
                <span><b className="text-slate-100">{h}.</b> {t}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
