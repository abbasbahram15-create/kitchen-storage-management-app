import { Component, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import { Logo } from "./icons";
import { Button } from "./kit";

function Broken() {
  const { t } = useI18n();
  // From the first page of the app, so a screen that keeps failing does not hold anyone.
  const again = () => { location.hash = "/"; location.reload(); };
  return <div className="gate"><header className="land-top"><Logo /></header><div className="gate-box"><div className="empty" role="alert"><h3>{t("err.screen")}</h3><Button onClick={again}>{t("try_again")}</Button></div></div></div>;
}

/** Whatever goes wrong while drawing a screen: words and a button, never an empty white page. */
export class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  render() { return this.state.broken ? <Broken /> : this.props.children; }
}
