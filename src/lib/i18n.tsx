import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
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
  const t = (key: Word, vars?: Vars) =>
    words[key][at].replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ""));
  const number = (n: number, max = 3) => new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(n);
  const day = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  return {
    lang, locale, t, number,
    dir: (lang === "ar" ? "rtl" : "ltr") as "rtl" | "ltr",
    has: (key: string): key is Word => key in words,
    days: (n: number) => (DAYS[lang][rules.select(n)] ?? DAYS[lang].other!).replace("{n}", number(n)),
    /** 12.5 kg, 30 pcs */
    qty: (n: number, unit: string) => `${number(n)} ${t(unit === "piece" ? "piece" : "kg")}`,
    /** Money, with extra decimals when the amount is a small price per unit. */
    money: (n: number, currency: string, unitPrice = false) =>
      new Intl.NumberFormat(locale, {
        style: "currency", currency, currencyDisplay: "narrowSymbol",
        ...(unitPrice && { minimumFractionDigits: 0, maximumFractionDigits: 3 }),
      }).format(n),
    moneyShort: (n: number, currency: string) =>
      new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 1, minimumFractionDigits: 0 }).format(n),
    date: (iso: string) => day(iso, { day: "numeric", month: "short", year: "numeric" }),
    dateShort: (iso: string) => day(iso, { day: "numeric", month: "short" }),
    dateLong: (iso: string) => day(iso, { weekday: "long", day: "numeric", month: "long" }),
    when: (stamp: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(stamp)),
    dayOf: (stamp: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(stamp)),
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
