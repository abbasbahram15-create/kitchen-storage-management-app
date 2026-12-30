import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { call, type HelpMessage } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { useKept } from "../lib/tools";
import { Button, Field, Problem, Show, useJob } from "../ui/kit";

export function Help() {
  const { t } = useI18n();
  return <><header className="page-head"><h1>{t("help_title")}</h1></header><p>{t("help_text")}</p><div className="panel" style={{ maxInlineSize: "44rem" }}><HelpChat /></div></>;
}
export function HelpChat() {
  const query = useQuery({ queryKey: ["help_list"], queryFn: () => call<HelpMessage[]>("help_list"), refetchInterval: 20_000 });
  return <Chat name="help" query={query} mine={(m) => !m.from_support} send={(p_body) => call("help_send", { p_body })} />;
}
export function Chat({ name, query, mine, send, other }: { name: string; query: { data?: HelpMessage[]; error: unknown; refetch: () => unknown }; mine: (m: HelpMessage) => boolean; send: (body: string) => Promise<unknown>; other?: string }) {
  const { t, when, comma } = useI18n();
  const [body, setBody] = useKept(name);
  const end = useRef<HTMLUListElement>(null);
  const job = useJob(() => send(body), () => setBody(""));
  const count = query.data?.length ?? 0;
  useEffect(() => { end.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); }, [count]);
  return (
    <>
      <Show query={query}>
        {(list) => list.length === 0 ? <p className="chat soft">{t("no_messages")}</p> : <ul className="chat" ref={end}>{list.map((m) => <li key={m.id} className={mine(m) ? "mine" : ""}><bdi>{m.body}</bdi><small>{mine(m) ? t("you") : other ?? t("support")}{comma}{when(m.at)}</small></li>)}</ul>}
      </Show>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void job.go(); }}>
        <Field label={t("message")}>{(id) => <textarea id={id} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} />}</Field>
        {job.error && <Problem text={job.error} />}
        <Button type="submit" look="main" busy={job.busy} disabled={!body.trim()}>{t("send")}</Button>
      </form>
    </>
  );
}
