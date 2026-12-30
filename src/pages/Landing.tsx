import { Link } from "react-router";
import type { Config } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useInstall } from "../lib/install";
import { apkVersion } from "../lib/tools";
import { Button } from "../ui/kit";
import { Icon, Logo, Pan } from "../ui/icons";
import { Contacts, LanguageButton } from "./Contacts";

export function Landing({ config }: { config?: Config }) {
  const { t, number, qty, lang } = useI18n();
  const install = useInstall();
  const month = config?.price_month ?? 100, year = config?.price_year ?? 1000;
  const usd = (n: number) => `$${number(n, 2)}`;
  const saves = month * 12 - year;
  const pans = [
    { name: t("land_rice"), left: 64, full: 100, unit: "kg" }, { name: t("land_chicken"), left: 38.5, full: 60, unit: "kg" },
    { name: t("land_oil"), left: 6, full: 40, unit: "piece" }, { name: t("land_tomato"), left: 21, full: 30, unit: "kg" },
  ];
  return (
    <div className="land">
      <header className="land-top"><Logo /><LanguageButton /><Link className="btn" to="/signin">{t("signin")}</Link></header>
      <main>
        <section className="hero">
          <div className="hero-text">
            <h1>{t("land_title")}</h1>
            <p>{t("land_text")}</p>
            <div className="prices" role="group" aria-label={t("price_title")}>
              <div><small>{t("price_monthly")}</small><strong><bdi dir="ltr">{usd(month)}</bdi></strong> {t("price_month")}</div>
              <div><small>{t("price_yearly")}</small><strong><bdi dir="ltr">{usd(year)}</bdi></strong> {t("price_year")}{saves > 0 && <small>{t("price_save", { amount: lang === "ar" ? `\u2066${usd(saves)}\u2069` : usd(saves) })}</small>}</div>
            </div>
            <p>{t("price_includes")}</p>
            <div className="actions">
              <Link className="btn btn-main" to="/start"><Icon name="codes" /><span>{t("enter_code")}</span></Link>
              {install && <Button icon="download" onClick={install}>{t("install_pc")}</Button>}
              {apkVersion === null && config?.apk_url && <a className="btn" href={config.apk_url}><Icon name="download" /><span>{t("get_android")}</span></a>}
            </div>
          </div>
          <div className="counter" aria-hidden>
            <div className="pans">
              {pans.map((p) => <div className="pan-cell" key={p.name}><Pan level={p.left / p.full} tone={p.left / p.full < 0.2 ? "low" : "ok"} /><strong>{qty(p.left, p.unit)}</strong><b>{p.name}</b><small>{t("used_n", { n: qty(p.full - p.left, p.unit) })}</small></div>)}
            </div>
          </div>
        </section>
      </main>
      <section className="land-start">
        <div><h2>{t("how_title")}</h2><ol className="steps"><li>{t("how_1")}</li><li>{t("how_2")}</li><li>{t("how_3")}</li></ol></div>
        {config && (config.whatsapp || config.phone || config.email) && <div><h2>{t("contact_us")}</h2><Contacts config={config} /></div>}
      </section>
      <footer className="land-foot"><Link className="btn btn-quiet" to="/admin">{t("owner_link")}</Link></footer>
    </div>
  );
}
