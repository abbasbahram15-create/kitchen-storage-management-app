import type { Config } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Icon } from "../ui/icons";

export function Contacts({ config, whatsappText }: { config?: Config; whatsappText?: string }) {
  const { t } = useI18n();
  if (!config) return null;
  const text = whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : "";
  return (
    <div className="contacts">
      {config.whatsapp && <a className="btn" href={`https://wa.me/${config.whatsapp}${text}`} target="_blank" rel="noreferrer"><Icon name="messages" /><span>{t("whatsapp")}</span><bdi dir="ltr">+{config.whatsapp}</bdi></a>}
      {config.phone && <a className="btn" href={`tel:${config.phone.replace(/[^\d+]/g, "")}`}><Icon name="phone" /><span>{t("call")}</span><bdi dir="ltr">{config.phone}</bdi></a>}
      {config.email && <a className="btn" href={`mailto:${config.email}`}><Icon name="mail" /><span>{t("email")}</span><bdi dir="ltr">{config.email}</bdi></a>}
    </div>
  );
}
export function LanguageButton({ className = "" }: { className?: string }) {
  const { t, lang, setLang } = useI18n();
  return <button type="button" className={`btn btn-quiet ${className}`} lang={lang === "en" ? "ar" : "en"} onClick={() => setLang(lang === "en" ? "ar" : "en")}><Icon name="language" /><span>{t("other_language")}</span></button>;
}
