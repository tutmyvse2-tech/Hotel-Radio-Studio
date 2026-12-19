"use client";

import { Check, Loader2, Star, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  DAYPART_BY_ID, STATUS_LABELS, STYLE_BY_ID, ZONE_BY_ID, type DaypartId, type StyleId, type ZoneId,
} from "@/lib/catalog";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback ниже */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/* ---------- Toasts ---------- */
type ToastKind = "ok" | "err" | "info";
interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(1);
  const push = useCallback((text: string, kind: ToastKind = "ok") => {
    const id = idRef.current++;
    setItems((p) => [...p.slice(-3), { id, text, kind }]);
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), kind === "err" ? 6000 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-[min(92vw,380px)] flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={cx(
              "pop pointer-events-auto flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm shadow-2xl backdrop-blur",
              t.kind === "ok" && "border-emerald-400/30 bg-emerald-950/80 text-emerald-100",
              t.kind === "err" && "border-red-400/40 bg-red-950/85 text-red-100",
              t.kind === "info" && "border-white/15 bg-slate-900/90 text-slate-100",
            )}
          >
            {t.kind === "ok" ? <Check size={16} className="mt-0.5 shrink-0" /> : null}
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Modal ---------- */
export function Modal({
  title, onClose, children, footer, width = "max-w-3xl",
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={cx("card pop relative flex max-h-[92vh] w-full flex-col overflow-hidden", width)}>
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="font-display text-lg font-semibold">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-5 py-3">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Stars ---------- */
export function Stars({
  value, onChange, size = 16, disabled,
}: {
  value: number | null;
  onChange?: (n: number) => void;
  size?: number;
  disabled?: boolean;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value || 0;
  return (
    <span className="inline-flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled || !onChange}
          aria-label={`Оценка ${n}`}
          title={onChange ? `Оценить ${n} из 5` : undefined}
          onMouseEnter={() => onChange && !disabled && setHover(n)}
          onClick={() => onChange?.(n)}
          className={cx("p-0.5 transition-transform", onChange && !disabled ? "cursor-pointer hover:scale-125" : "cursor-default")}
        >
          <Star
            size={size}
            className={n <= shown ? "text-amber-300" : "text-white/20"}
            fill={n <= shown ? "currentColor" : "none"}
            strokeWidth={1.8}
          />
        </button>
      ))}
    </span>
  );
}

/* ---------- Chips ---------- */
const STATUS_STYLE: Record<string, string> = {
  queued: "border-white/15 bg-white/5 text-slate-300",
  generating: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  review: "border-amber-300/40 bg-amber-300/10 text-amber-200",
  approved: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  defect: "border-red-400/45 bg-red-400/10 text-red-200",
  failed: "border-orange-400/45 bg-orange-400/10 text-orange-200",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span className={cx("chip", STATUS_STYLE[status])}>
      {status === "generating" ? <Loader2 size={12} className="spin" /> : null}
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function StyleChip({ id }: { id: StyleId }) {
  const s = STYLE_BY_ID[id];
  return (
    <span className="chip" style={{ borderColor: `${s?.color}66`, background: `${s?.color}1f`, color: s?.color }}>
      {s?.ru ?? id}
    </span>
  );
}

export function SlotChips({ zone, daypart }: { zone: ZoneId; daypart: DaypartId }) {
  const z = ZONE_BY_ID[zone];
  const d = DAYPART_BY_ID[daypart];
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[0.82rem] font-medium leading-tight">
        {z?.emoji} {z?.ru}
      </span>
      <span className="text-xs text-slate-400">
        {d?.emoji} {d?.ru} <span className="text-slate-500">· {d?.hours}</span>
      </span>
    </div>
  );
}

export function Eq({ paused }: { paused?: boolean }) {
  return (
    <span className={cx("eq", paused && "paused")}>
      <i />
      <i />
      <i />
    </span>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="spin" />;
}

/* ---------- Popup menu (portal, fixed) ---------- */
export interface MenuItem {
  label: string;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  divider?: boolean;
  hint?: string;
}

export function PopMenu({
  button, items, title, width = 250,
}: {
  button: ReactNode;
  items: MenuItem[];
  title?: string;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const est = items.length * 38 + 16;
    const left = Math.min(Math.max(8, r.right - width), window.innerWidth - width - 8);
    if (r.bottom + est + 12 > window.innerHeight && r.top > est) setPos({ left, bottom: window.innerHeight - r.top + 6 });
    else setPos({ left, top: r.bottom + 6 });
  }, [open, items.length, width]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("scroll", close, true);
    window.addEventListener("keydown", esc);
    window.addEventListener("resize", () => setOpen(false));
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <>
      <button ref={btnRef} type="button" className="icon-btn" title={title} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        {button}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              className="pop fixed z-[90] overflow-hidden rounded-xl border border-white/15 bg-[#141a27] py-1.5 shadow-2xl"
              style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width }}
            >
              {items.map((it, i) =>
                it.divider ? (
                  <div key={i} className="my-1 h-px bg-white/10" />
                ) : (
                  <button
                    key={i}
                    role="menuitem"
                    className={cx(
                      "flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[0.82rem] transition-colors hover:bg-white/10",
                      it.danger ? "text-red-300" : "text-slate-100",
                    )}
                    onClick={() => {
                      setOpen(false);
                      it.onClick?.();
                    }}
                  >
                    <span className="w-4 shrink-0 text-slate-400">{it.icon}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.hint ? <span className="text-[0.68rem] text-slate-500">{it.hint}</span> : null}
                  </button>
                ),
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function ProgressBar({ value, color = "#e8b563", className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cx("h-1.5 w-full overflow-hidden rounded-full bg-white/10", className)}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, value * 100))}%`, background: color }} />
    </div>
  );
}
