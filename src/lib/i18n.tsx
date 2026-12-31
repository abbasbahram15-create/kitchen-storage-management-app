import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { daysUntil } from "./tools";
import { words, type Word } from "./words";

export type Lang = "en" | "ar";
type Vars = Record<string, string | number>;

const DAYS: Record<Lang, Partial<Record<Intl.LDMLPluralRule, string>>> = {
  en: { one: "1 day", other: "{n} days" },
  ar: { zero: "أقل من يوم", one: "يوم واحد", two: "يومان", few: "{n} أيام", many: "{n} يوماً", other: "{n} يوم" },
};

function build(lang: Lang) {
  // Western digits in both languages, matching what people type and what Excel shows.
  const locale = lang === "ar" ? "ar-u-nu-latn-ca-gregory" : "en-GB";
  const rules = new Intl.PluralRules(lang);
  const at = lang === "ar" ? 1 : 0;
  // A name in the other script is fenced off, or it would drag the words around it out of order.
  const other = lang === "ar" ? /^[^\u0590-\u08FF]*[A-Za-z][^\u0590-\u08FF]*$/ : /[\u0590-\u08FF]/;
  const fence = (v: string | number) => (typeof v === "string" && other.test(v) ? `\u2068${v}\u2069` : String(v));
  const t = (key: Word, vars?: Vars) => words[key][at].replace(/\{(\w+)\}/g, (_, k) => fence(vars?.[k] ?? ""));
  const number = (n: number, max = 3) => new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(n);
  const day = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  const days = (n: number, after = false) =>
    (after && lang === "ar" && n === 2 ? "يومين" : DAYS[lang][rules.select(n)] ?? DAYS[lang].other!).replace("{n}", number(n));
  const dayOf = (stamp: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(stamp));
  // The decimals are said out loud because browsers disagree about the dinar: Safari would write 1,250.000.
  const dinars = (most: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "IQD", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: most });
  const whole = dinars(0), fine = dinars(2);
  return {
    lang, locale, t, number, fence,
    dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr",
    has: (key: string): key is Word => key in words,
    /** `after` a word such as "in" or "add", where Arabic changes the ending of "two days". */
    days,
    /** When a subscription ends or ended. */
    ends: (stamp: string) => { const left = daysUntil(stamp); return left > 0 ? t("ends_on", { date: dayOf(stamp), days: days(left) }) : t("ended_on", { date: dayOf(stamp) }); },
    /** 12.5 kg, 30 pcs */
    qty: (n: number, unit: string) => `${number(n)} ${t(unit !== "piece" ? "kg" : rules.select(n) === "few" ? "pieces" : "piece")}`,
    /** Joins short facts on one line. */
    comma: lang === "ar" ? "، " : ", ",
    /** Iraqi dinars, whole as they are paid. Only a price per unit under 100 shows a fraction. */
    money: (n: number, unitPrice = false) => (unitPrice && n < 100 ? fine : whole).format(n),
    /** 1.2K, 3 مليون: for chart axes, where the title says dinars. */
    short: (n: number) => new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 2 }).format(n),
    date: (iso: string) => day(iso, { day: "numeric", month: "short", year: "numeric" }),
    dateShort: (iso: string) => day(iso, { day: "numeric", month: "short" }),
    dateLong: (iso: string) => day(iso, { weekday: "long", day: "numeric", month: "long" }),
    when: (stamp: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(stamp)),
    dayOf,
  };
}

export type I18n = ReturnType<typeof build> & { setLang: (l: Lang) => void };
const Context = createContext<I18n>(null!);
export const useI18n = () => useContext(Context);

const stored = (): Lang => {
  const saved = localStorage.getItem("lang");
  if (saved === "en" || saved === "ar") return saved;
  return navigator.language?.startsWith("ar") ? "ar" : "en";
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>(stored);
  const value = useMemo(() => ({
    ...build(lang),
    setLang: (l: Lang) => { localStorage.setItem("lang", l); setLang(l); },
  }), [lang]);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = value.dir;
  }, [lang, value.dir]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
