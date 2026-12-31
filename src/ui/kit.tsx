import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AppError, MEALS, type Meal } from "../lib/api";
import { useI18n, type I18n } from "../lib/i18n";
import { addDays, digits, isoDay, parseAmount, parseCash, tidy, unclear, useOnline, useToday } from "../lib/tools";
import type { Word } from "../lib/words";
import { dateProblem } from "../lib/workspace";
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
interface Told { "aria-invalid"?: boolean; "aria-describedby"?: string }
export function Field({ label, help, error, children }: { label: string; help?: ReactNode; error?: string; children: (id: string, told: Told) => ReactNode }) {
  const id = useId();
  const told = error ? { "aria-invalid": true, "aria-describedby": `${id}-n` } : help ? { "aria-describedby": `${id}-n` } : {};
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id, told)}
      {error ? <p className="field-error" id={`${id}-n`}>{error}</p> : help && <p className="field-help" id={`${id}-n`}>{help}</p>}
    </div>
  );
}
type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { label: string; help?: ReactNode; error?: string; value: string; onChange: (v: string) => void };
export function TextField({ label, help, error, onChange, ...rest }: TextProps) {
  return <Field label={label} help={help} error={error}>{(id, told) => <input id={id} {...told} autoComplete="off" {...rest} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
/** What a number box is for: how it is read, how many decimals it keeps, and an example for someone who typed it unclearly. */
const NUMBERS = { kg: [3, "12.5"], piece: [3, "120"], whole: [0, "250"], dinars: [0, "1500000"], price: [2, "216.5"], dollars: [2, "99.5"] } as const;
/** Not part of any number. */
const ODD = /[^\d٠-٩۰-۹.,،٫٬\s]/;
/** Marks nobody sees that come along when an amount is copied from an Arabic message. */
const HIDDEN = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
/** Numbers as text, so phones show the number pad and Arabic digits work. Nothing is guessed: what is not clear is asked about,
 *  and a Dialog does not save it. The box ends up with plain digits, because typing around commas turns 150,000 into something
 *  else by one key. How the app reads it stands under it when marks were typed or the sum is large, so a missing nought shows. */
export function NumberField({ kind, was, suffix, ...rest }: TextProps & { kind: keyof typeof NUMBERS; suffix?: string; /** The amount already in the books. */ was?: number }) {
  const { t, qty, number, money } = useI18n();
  const { label, help, error, onChange, value, ...input } = rest;
  const [decimals, example] = NUMBERS[kind], amount = kind === "kg" || kind === "piece";
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = box.current!.form, stop = () => setTyping(false);
    form?.addEventListener("submit", stop, true);
    return () => form?.removeEventListener("submit", stop, true);
  }, []);
  const n = amount ? parseAmount(value, kind === "piece", was) : parseCash(value, decimals === 2 ? 2 : 0);
  const unread = value.trim() !== "" && n === null;
  let says: string | undefined;
  if (unread && amount && unclear(value, kind === "piece")) {
    const a = parseCash(value)!, b = tidy(a / 1000);
    says = t(parseAmount(b, kind === "piece") === null ? "number_unclear" : "comma_unclear", { a: tidy(a), b, n: tidy(a) });
  } else if (unread && !typing) says = t("number_unclear", { n: example });
  const plain = digits(value.trim()), marks = n !== null && plain !== tidy(n, decimals) && (kind !== "kg" || /[^\d.]/.test(plain));
  const large = n !== null && n >= 1000 && (kind === "dinars" || kind === "price");
  const reads = n !== null && kind !== "dollars" && (marks || large) ? (amount ? qty(n, kind) : kind === "whole" ? number(n) : money(n, kind === "price")) : null;
  return (
    <Field label={label} help={reads ? <>{reads}{help && <><br />{help}</>}</> : help} error={says ?? error}>
      {(id, told) => (
        <div className="with-suffix">
          <input id={id} {...told} ref={box} inputMode={decimals ? "decimal" : "numeric"} autoComplete="off" dir="ltr" {...input} value={value} data-number data-unread={unread || undefined}
            onChange={(e) => {
              const v = e.target.value.replace(HIDDEN, ""), pasted = /Paste|Drop/.test((e.nativeEvent as InputEvent).inputType ?? "");
              // A wrong key does nothing. Pasted words are shown and asked about, or the number before them would be saved.
              if (ODD.test(v) && !pasted && !ODD.test(value)) return;
              setTyping(!ODD.test(v)); onChange(v);
            }}
            onBlur={(e) => {
              if (document.activeElement === e.currentTarget) return; // only the window was left, perhaps in the middle of 1.5
              setTyping(false);
              // Plain digits stay as typed: 1.250 kg turned into pieces has to be asked about, and 1.25 would not be.
              const to = n === null ? value : Number(plain) === n ? plain : tidy(n, decimals);
              if (to !== value) onChange(to);
            }} />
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
      {(id, told) => (
        <>
          <div className="with-suffix">
            <input id={id} {...told} type={shown ? "text" : "password"} dir="ltr" autoCapitalize="none" spellCheck={false} {...rest} onChange={(e) => onChange(e.target.value)} />
            <IconButton icon={shown ? "eye-off" : "eye"} label={t(shown ? "hide_password" : "show_password")} onClick={() => setShown(!shown)} />
          </div>
          {extra}
        </>
      )}
    </Field>
  );
}
export function DateField({ label, value, onChange, future }: { label: string; value: string; onChange: (v: string) => void; future?: boolean }) {
  const { t } = useI18n();
  const today = useToday();
  const [typing, setTyping] = useState(false);
  // Typing a date can get past the calendar's limits. Half a date is empty: keep it so, because putting the old
  // one back would mix the two. Half dates and half years are only pointed out once the person has left the field.
  const wrong = future ? (value < today ? "err.redeem_by" : null) : dateProblem(value);
  const early = typing && (wrong === "err.date_empty" || wrong === "err.year" || (future && value < "2000"));
  return <Field label={label} error={wrong && !early ? t(wrong) : undefined}>{(id, told) => <input id={id} {...told} type="date" required value={value} {...(future ? { min: today } : { max: today })} onBlur={() => setTyping(false)} onChange={(e) => { setTyping(true); onChange(e.target.value); }} />}</Field>;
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

/** Type to search; the list opens under the field. `free` takes any name, and `other` says what a new one does.
 *  With `respell`, Enter keeps a known name the way it was typed now: that is how a manager corrects its spelling. */
export function Combo<T extends { name: string }>({ label, value, onText, onPick, options, detail, free, respell, other, empty, placeholder, error }: {
  label: string; value: string; onText: (v: string) => void; onPick: (o: T) => void; options: T[];
  detail?: (o: T) => ReactNode; free?: boolean; respell?: boolean; other?: (typed: string) => string; empty?: string; placeholder?: string; error?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState<number | null>(null);
  const list = useId();
  const q = fold(value);
  // The very item that was typed comes first, then the ones that contain it.
  const [exact, found, all] = useMemo(() => {
    const same = q ? options.filter((o) => fold(o.name) === q) : [];
    const rest = options.filter((o) => !same.includes(o) && (same.length > 0 || fold(o.name).includes(q)));
    return [same.length > 0, [...same, ...rest].slice(0, 50), same.length + rest.length];
  }, [options, q]);
  // In a field that takes new names, Enter keeps what was typed unless the person chose with the arrows.
  const at = moved ?? ((exact && !(respell && found[0].name !== value.trim())) || !free ? 0 : -1);
  const pick = (o: T) => { onPick(o); setMoved(null); setOpen(false); };
  const note = found.length ? (all > found.length ? t("more_items") : null) : q ? (other ? other(value.trim()) : empty) : options.length ? null : empty;
  useEffect(() => { if (open && moved !== null) document.getElementById(`${list}-${moved}`)?.scrollIntoView({ block: "nearest" }); }, [open, moved, list]);
  return (
    <Field label={label} error={error}>
      {(id, told) => (
        <div className="combo" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
          <input id={id} {...told} role="combobox" aria-expanded={open} aria-controls={list} aria-activedescendant={open && found[at] ? `${list}-${at}` : undefined} autoComplete="off" placeholder={placeholder} value={value} maxLength={80}
            onClick={() => setOpen(true)}
            onChange={(e) => { onText(e.target.value); setMoved(null); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); if (open) setMoved(Math.max(0, Math.min(found.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))); }
              else if (e.key === "Enter" && open && q) { e.preventDefault(); if (found[at]) pick(found[at]); else setOpen(false); }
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
/** The Android app's Back button asks this first: closes the dialog on top and says whether there was one. */
declare global { interface Window { axialBack?: () => boolean } }
window.axialBack = () => {
  const top = [...document.querySelectorAll("dialog[open]")].pop();
  top?.dispatchEvent(new Event("cancel", { cancelable: true }));
  return !!top;
};

/** `error` is what went wrong with the whole form. It sits above the buttons, where it is always in view. */
export function Dialog({ title, onClose, children, actions, onSubmit, wide, error }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; onSubmit?: () => void; wide?: boolean; error?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // Start at the first field. On a phone that would throw the keyboard over the form, so only the dialog is announced.
    const first = d.querySelector<HTMLInputElement>(".dialog-body :is(input, select, textarea):not(:disabled)");
    const field = first?.type === "radio" ? d.querySelector<HTMLElement>(`input[name="${CSS.escape(first.name)}"]:checked`) ?? first : first;
    (field && matchMedia("(pointer: fine)").matches ? field : d).focus();
    return () => d.close();
  }, []);
  const [unread, setUnread] = useState(false);
  const submit = () => {
    const box = ref.current!.querySelector<HTMLElement>("[data-unread]");
    setUnread(!!box);
    if (box) return box.focus();
    onSubmit!();
    // Once the fields have said what is wrong with them, go to the first one.
    setTimeout(() => ref.current?.querySelector<HTMLElement>('.field [aria-invalid="true"]')?.focus());
  };
  // Pressing Save keeps a number box in use until the press is done. Leaving it earlier can take a line away, and Save would move from under the mouse.
  const body = <><div className="dialog-body">{children}</div>{(actions || error) && <footer onMouseDown={(e) => { if (document.activeElement?.matches("[data-number]")) e.preventDefault(); }}>{(unread || error) && <Problem text={unread ? t("err.unread") : error!} />}{actions}</footer>}</>;
  return (
    // A phone's Back button can close it without asking first.
    <dialog ref={ref} className={wide ? "wide" : ""} aria-label={title} tabIndex={-1} onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={() => { if (!ref.current?.open) onClose(); }}>
      <header><h2>{title}</h2><IconButton icon="close" label={t("close")} onClick={onClose} /></header>
      {onSubmit ? <form noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>{body}</form> : body}
    </dialog>
  );
}
/** The reply to a save was lost, then the form was changed and saved again. The first one is in the books, and
 *  only the person knows whether this is a correction of it or the next entry. Closing goes back to the form. */
export function AlreadySaved({ same, another, onBack }: { same: () => void; another: () => void; onBack: () => void }) {
  const { t } = useI18n();
  return <Dialog title={t("sent_title")} onClose={onBack} actions={<><Button onClick={same}>{t("sent_same")}</Button><Button look="main" onClick={another}>{t("sent_new")}</Button></>}><p>{t("sent_text")}</p></Dialog>;
}
/** Changes the form and waits until it is on screen, so that a save started right after uses it. */
export const now = (change: () => void) => flushSync(change);
export const isKey = (e: unknown, key: string) => e instanceof AppError && e.key === key;
/** `onClose` when it is done. `onBack` when the person changes their mind, to return to the form they came from. */
export function Confirm({ title, text, action, look = "danger", keep, run, onClose, onBack = onClose }: { title: string; text: string; action: string; look?: "danger" | "main"; keep?: string; run: () => Promise<unknown>; onClose: () => void; onBack?: () => void }) {
  const { t } = useI18n();
  const job = useJob(run, onClose);
  return (
    <Dialog title={title} onClose={onBack} error={job.error} actions={<><Button onClick={onBack}>{keep ?? t("cancel")}</Button><Button look={look} busy={job.busy} onClick={job.go}>{action}</Button></>}>
      <p>{text}</p>
    </Dialog>
  );
}
export const Problem = ({ text }: { text: string }) => <p className="problem" role="alert"><Icon name="alert" />{text}</p>;

/** Runs one save at a time, words any refusal, then refreshes what is on screen. When the form was closed while
 *  its save was on the way, it leaves the next form alone, and a refusal is said in a toast instead. */
export function useJob(run: () => Promise<unknown>, done?: () => void) {
  const i = useI18n();
  const toast = useToast();
  const shown = useRef(true);
  useEffect(() => { shown.current = true; return () => { shown.current = false; }; }, []);
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState<unknown>(null);
  const running = useRef(false);
  const latest = useRef(run);
  latest.current = run;
  const go = async () => {
    if (running.current) return false;
    running.current = true; setBusy(true); setRaw(null);
    try {
      await latest.current();
      client.invalidateQueries();
      if (shown.current) done?.();
      return shown.current;
    } catch (e) {
      if (isKey(e, "err.gone")) return false;
      if (!(e instanceof AppError)) console.error(e);
      // Someone else was quicker, or an earlier try did arrive: show how things stand.
      if (["err.sent_before", "err.changed", "err.missing", "err.network", "err.code_used", "err.username_taken"].some((k) => isKey(e, k))) client.invalidateQueries();
      if (shown.current) setRaw(e); else toast(problem(i, e));
      return false;
    } finally { running.current = false; setBusy(false); }
  };
  return { go, busy, error: raw ? problem(i, raw) : "", raw, reset: () => setRaw(null) };
}

// Toast -------------------------------------------------------------------------
const ToastContext = createContext({ show: (_text: string) => {}, wipe: () => {}, person: { current: 0 } });
/** `wipe` when another person takes over the device. */
export const useToasts = () => useContext(ToastContext);
/** Whether the person who opened this part of the app is still the one at the device. */
export function useStillHere() {
  const { person } = useToasts();
  const mine = useRef(person.current);
  return useCallback(() => mine.current === person.current, [person]);
}
/** Says something to that person. A save that ends after someone else has signed in keeps quiet. */
export function useToast() {
  const { show } = useToasts(), still = useStillHere();
  return useCallback((text: string) => { if (still()) show(text); }, [show, still]);
}
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  const timer = useRef(0);
  const person = useRef(0);
  const all = useMemo(() => {
    const show = (s: string) => { setText(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => setText(""), 3500); };
    return { show, wipe: () => { person.current++; setText(""); }, person };
  }, []);
  const el = useRef<HTMLDivElement>(null);
  // Popovers sit above dialogs, which a fixed element cannot. Phones that do not have them yet show the fixed element.
  useEffect(() => { const p = el.current; if (!p?.showPopover) return; if (text) { p.hidePopover(); p.showPopover(); } else p.hidePopover(); }, [text]);
  return <ToastContext.Provider value={all}>{children}<div ref={el} popover="manual" className="toast" role="status">{text}</div></ToastContext.Provider>;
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
/** The chosen period. "7 days" keeps meaning the last seven days on a screen left open overnight. */
export function useRange(kind: string): [Range, (r: Range) => void] {
  const today = useToday();
  const [value, set] = useState(() => rangeOf(kind));
  return [useMemo(() => (value.kind === "custom" ? value : rangeOf(value.kind)), [value, today]), set]; // eslint-disable-line
}
/** Keeps a half-typed date to itself, and goes back to the last whole one if it is left unfinished. */
function RangeDate({ label, value, min, max, onChange }: { label: string; value: string; min: string; max: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  return <input type="date" aria-label={label} value={text} min={min} max={max} onBlur={() => setText(value)} onChange={(e) => { const v = e.target.value; setText(v); if (v >= "2000") onChange(v); }} />;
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
          <RangeDate label={t("from")} value={value.from} max={value.to} min={addDays(value.to, -400)} onChange={(from) => onChange({ ...value, from })} />
          <RangeDate label={t("to")} value={value.to} min={value.from} max={isoDay()} onChange={(to) => onChange({ ...value, to })} />
        </>
      )}
    </div>
  );
}


