import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AppError, MEALS, type Meal } from "../lib/api";
import { useI18n, type I18n } from "../lib/i18n";
import { addDays, isoDay, parseNumber, tidy, unclear, useOnline } from "../lib/tools";
import type { Word } from "../lib/words";
import { Icon, type IconName } from "./icons";

export function problem(i: I18n, e: unknown): string {
  const { key, vars } = e instanceof AppError ? e : new AppError("err.unknown");
  const v = { ...vars };
  if (key === "err.stock") v.short = i.qty(Number(v.short), String(v.unit));
  if (key === "err.item_unit") v.unit = i.t(v.unit === "piece" ? "unit_piece" : "unit_kg");
  return i.t(i.has(key) ? key : "err.unknown", v);
}

// Buttons -----------------------------------------------------------------------
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: "main" | "plain" | "quiet" | "danger"; icon?: IconName; busy?: boolean };
export function Button({ look = "plain", icon, busy, children, className = "", disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={`btn btn-${look} ${className}`} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon name={icon} />}{children && <span>{children}</span>}
    </button>
  );
}
export function IconButton({ icon, label, ...rest }: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="icon-btn" aria-label={label} title={label} {...rest}><Icon name={icon} /></button>;
}

// Fields ------------------------------------------------------------------------
export function Field({ label, help, error, children }: { label: string; help?: ReactNode; error?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <p className="field-error">{error}</p> : help && <p className="field-help">{help}</p>}
    </div>
  );
}
type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { label: string; help?: ReactNode; error?: string; value: string; onChange: (v: string) => void };
export function TextField({ label, help, error, onChange, ...rest }: TextProps) {
  return <Field label={label} help={help} error={error}>{(id) => <input id={id} autoComplete="off" {...rest} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
/** Numbers as text, so phones show the number pad and Arabic digits work. */
export function NumberField({ suffix, whole, exact, ...rest }: TextProps & { suffix?: string; whole?: boolean; /** Read with parseAmount: 1,250 is asked about, not guessed. */ exact?: boolean }) {
  const { t } = useI18n();
  const { label, help, error, onChange, ...input } = rest;
  const asks = exact && unclear(input.value) && t("comma_unclear", { a: tidy(parseNumber(input.value)!), b: tidy(parseNumber(input.value)! / 1000) });
  return (
    <Field label={label} help={help} error={asks || error}>
      {(id) => (
        <div className="with-suffix">
          <input id={id} inputMode={whole ? "numeric" : "decimal"} autoComplete="off" dir="ltr" {...input}
            onChange={(e) => (e.target.value === "" || /^[\d٠-٩۰-۹.,،٫٬\s]*$/.test(e.target.value)) && onChange(e.target.value)} />
          {suffix && <span>{suffix}</span>}
        </div>
      )}
    </Field>
  );
}
export function PasswordField({ onChange, label, help, error, extra, ...rest }: TextProps & { extra?: ReactNode }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} help={help} error={error}>
      {(id) => (
        <>
          <div className="with-suffix">
            <input id={id} type={shown ? "text" : "password"} dir="ltr" autoCapitalize="none" spellCheck={false} {...rest} onChange={(e) => onChange(e.target.value)} />
            <IconButton icon={shown ? "eye-off" : "eye"} label={t(shown ? "hide_password" : "show_password")} onClick={() => setShown(!shown)} />
          </div>
          {extra}
        </>
      )}
    </Field>
  );
}
export function DateField({ label, value, onChange, future }: { label: string; value: string; onChange: (v: string) => void; future?: boolean }) {
  return <Field label={label}>{(id) => <input id={id} type="date" required value={value} {...(future ? { min: isoDay() } : { max: isoDay() })} onChange={(e) => e.target.value && onChange(e.target.value)} />}</Field>;
}
export function SelectField({ label, help, value, onChange, children }: { label: string; help?: ReactNode; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return <Field label={label} help={help}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>}</Field>;
}
export function Choice<T extends string | number>({ label, value, options, onChange, disabled }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend>{label}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} /><span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function MealChoice({ value, onChange }: { value: Meal; onChange: (m: Meal) => void }) {
  const { t } = useI18n();
  return <Choice label={t("meal")} value={value} onChange={onChange} options={MEALS.map((m) => ({ value: m, label: t(m) }))} />;
}
/** Breakfast in the morning, lunch until late afternoon, dinner after. */
export const likelyMeal = (): Meal => { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 17 ? "lunch" : "dinner"; };

/** Type to search; the list opens under the field. `other` offers what was typed when nothing matches exactly. */
export function Combo<T extends { name: string }>({ label, value, onText, onPick, options, detail, other, empty, placeholder, error, autoFocus }: {
  label: string; value: string; onText: (v: string) => void; onPick: (o: T) => void; options: T[];
  detail?: (o: T) => ReactNode; other?: (typed: string) => string; empty?: string; placeholder?: string; error?: string; autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const list = useId();
  const q = fold(value);
  const exact = options.some((o) => fold(o.name) === q);
  const found = useMemo(() => (exact || !q ? options : options.filter((o) => fold(o.name).includes(q))).slice(0, 50), [options, q, exact]);
  const pick = (o: T) => { onPick(o); setOpen(false); };
  const note = found.length ? null : q ? (other ? other(value.trim()) : empty) : options.length ? null : empty;
  return (
    <Field label={label} error={error}>
      {(id) => (
        <div className="combo" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
          <input id={id} role="combobox" aria-expanded={open} aria-controls={list} aria-activedescendant={open && found[at] ? `${list}-${at}` : undefined} autoComplete="off" autoFocus={autoFocus} placeholder={placeholder} value={value} maxLength={80}
            onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
            onChange={(e) => { onText(e.target.value); setAt(0); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setAt((a) => Math.max(0, Math.min(found.length - 1, a + (e.key === "ArrowDown" ? 1 : -1)))); }
              else if (e.key === "Enter" && open && found[at] && q) { e.preventDefault(); pick(found[at]); }
              else if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
            }} />
          {open && (found.length > 0 || note) && (
            <ul id={list} role="listbox">
              {found.map((o, n) => (
                <li key={o.name} id={`${list}-${n}`} role="option" aria-selected={n === at} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
                  <bdi>{o.name}</bdi>{detail && <small>{detail(o)}</small>}
                </li>
              ))}
              {note && <li className="combo-note">{note}</li>}
            </ul>
          )}
        </div>
      )}
    </Field>
  );
}
/** Same folding as app.name_key in the database, so the app recognises an item the server would. */
export const fold = (s: string) => s.normalize("NFKC").toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F]/g, "").replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
  .replace(/[\u0649\u06CC]/g, "\u064A").replace(/\u0629/g, "\u0647").replace(/\u06A9/g, "\u0643").replace(/\s+/g, " ").trim();

// Dialogs -----------------------------------------------------------------------
export function Dialog({ title, onClose, children, actions, onSubmit, wide }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; onSubmit?: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  const body = <><div className="dialog-body">{children}</div>{actions && <footer>{actions}</footer>}</>;
  return (
    <dialog ref={ref} className={wide ? "wide" : ""} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><IconButton icon="close" label={t("close")} onClick={onClose} /></header>
      {onSubmit ? <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{body}</form> : body}
    </dialog>
  );
}
export function Confirm({ title, text, action, look = "danger", keep, run, onClose }: { title: string; text: string; action: string; look?: "danger" | "main"; keep?: string; run: () => Promise<unknown>; onClose: () => void }) {
  const { t } = useI18n();
  const job = useJob(run, onClose);
  return (
    <Dialog title={title} onClose={onClose} actions={<><Button onClick={onClose}>{keep ?? t("cancel")}</Button><Button look={look} busy={job.busy} onClick={job.go}>{action}</Button></>}>
      <p>{text}</p>{job.error && <Problem text={job.error} />}
    </Dialog>
  );
}
export const Problem = ({ text }: { text: string }) => <p className="problem" role="alert"><Icon name="alert" />{text}</p>;

/** Runs one save at a time, words any refusal, then refreshes what is on screen. */
export function useJob(run: () => Promise<unknown>, done?: () => void) {
  const i = useI18n();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState<unknown>(null);
  const running = useRef(false);
  const go = async () => {
    if (running.current) return false;
    running.current = true; setBusy(true); setRaw(null);
    try {
      await run();
      client.invalidateQueries();
      done?.();
      return true;
    } catch (e) {
      if (!(e instanceof AppError)) console.error(e);
      setRaw(e);
      return false;
    } finally { running.current = false; setBusy(false); }
  };
  return { go, busy, error: raw ? problem(i, raw) : "", raw, reset: () => setRaw(null) };
}

// Toast -------------------------------------------------------------------------
const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  const timer = useRef(0);
  const show = useCallback((s: string) => { setText(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => setText(""), 3500); }, []);
  const el = useRef<HTMLDivElement>(null);
  // Popovers sit above dialogs, which a fixed element cannot.
  useEffect(() => { const p = el.current; if (!p?.showPopover) return; if (text) { p.hidePopover(); p.showPopover(); } else p.hidePopover(); }, [text]);
  return <ToastContext.Provider value={show}>{children}<div ref={el} popover="manual" className="toast" role="status">{text}</div></ToastContext.Provider>;
}

// States ------------------------------------------------------------------------
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="empty"><i className="pan-outline" aria-hidden /><h3>{title}</h3>{text && <p>{text}</p>}{action}</div>;
}
export function Loading() { const { t } = useI18n(); return <div className="loading" role="status" aria-label={t("loading")}><i /><i /><i /></div>; }
export function LoadProblem({ error, retry }: { error: unknown; retry: () => void }) {
  const i = useI18n();
  return <div className="empty"><h3>{problem(i, error)}</h3><Button onClick={retry}>{i.t("try_again")}</Button></div>;
}
export function Show<T>({ query, children }: { query: { data?: T; error: unknown; refetch: () => unknown }; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  return query.error ? <LoadProblem error={query.error} retry={query.refetch} /> : <Loading />;
}
export function OfflineBar() { const { t } = useI18n(); return useOnline() ? null : <p className="bar bar-warn" role="status">{t("offline")}</p>; }

// Date range --------------------------------------------------------------------
export interface Range { kind: string; from: string; to: string }
export function rangeOf(kind: string): Range {
  const to = isoDay();
  if (kind === "month") return { kind, from: to.slice(0, 8) + "01", to };
  if (kind === "last") { const end = addDays(to.slice(0, 8) + "01", -1); return { kind, from: end.slice(0, 8) + "01", to: end }; }
  return { kind, from: addDays(to, kind === "30" ? -29 : -6), to };
}
export function RangePicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { t } = useI18n();
  const kinds: [string, Word][] = [["7", "range_7"], ["30", "range_30"], ["month", "range_month"], ["last", "range_last"], ["custom", "range_custom"]];
  return (
    <div className="range">
      <select aria-label={t("period")} value={value.kind} onChange={(e) => onChange(e.target.value === "custom" ? { ...value, kind: "custom" } : rangeOf(e.target.value))}>
        {kinds.map(([k, w]) => <option key={k} value={k}>{t(w)}</option>)}
      </select>
      {value.kind === "custom" && (
        <>
          <input type="date" aria-label={t("from")} value={value.from} max={value.to} min={addDays(value.to, -400)} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
          <input type="date" aria-label={t("to")} value={value.to} min={value.from} max={isoDay()} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
        </>
      )}
    </div>
  );
}

export const useWhole = (text: string) => { const n = text.trim() === "" ? 0 : parseNumber(text); return n !== null && Number.isInteger(n) && n >= 0 ? n : NaN; };
