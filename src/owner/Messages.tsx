import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { call, type HelpMessage, type Thread } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Button, Empty, Show } from "../ui/kit";
import { Chat } from "../kitchen/Help";

export function Messages() {
  const { t, when, comma } = useI18n();
  const [open, setOpen] = useState<string | null>(null);
  const list = useQuery({ queryKey: ["admin_threads"], queryFn: () => call<Thread[]>("admin_threads"), refetchInterval: 20_000 });
  return (
    <>
      <header className="page-head"><h1>{t("messages")}</h1></header>
      <Show query={list}>
        {(all) => {
          if (!all.length) return <div className="panel"><Empty title={t("messages_empty")} text={t("messages_empty_text")} /></div>;
          const thread = all.find((x) => x.member_id === open);
          return (
            <div className={`panel split${thread ? " reading" : ""}`}>
              <ul className="rows">
                {all.map((x) => (
                  <li key={x.member_id}><button type="button" className={`row${x.member_id === open ? " active" : ""}`} aria-current={x.member_id === open || undefined} onClick={() => setOpen(x.member_id)}>
                    <span className="row-main"><bdi>{x.full_name}</bdi>{comma}<bdi>{x.company}</bdi></span><span className="row-side">{x.unread > 0 && <span className="badge">{x.unread}</span>}</span><span className="row-note">{x.last_body.slice(0, 80)}</span><span className="row-note">{when(x.last_at)}</span>
                  </button></li>
                ))}
              </ul>
              {thread && <Conversation key={thread.member_id} thread={thread} onBack={() => setOpen(null)} />}
            </div>
          );
        }}
      </Show>
    </>
  );
}
function Conversation({ thread, onBack }: { thread: Thread; onBack: () => void }) {
  const { t } = useI18n();
  const query = useQuery({ queryKey: ["admin_thread", thread.member_id], queryFn: () => call<HelpMessage[]>("admin_thread", { p_member: thread.member_id }), refetchInterval: 20_000 });
  return (
    <div>
      <div className="actions" style={{ padding: "1rem 1rem 0" }}><Button className="split-back" icon="back" onClick={onBack}>{t("messages")}</Button><h2 style={{ marginInlineEnd: "auto" }}><bdi>{thread.company}</bdi></h2><Link className="btn" to={`/admin/company/${thread.company_id}`}>{t("open_company")}</Link></div>
      <Chat name={`reply-${thread.member_id}`} query={query} mine={(m) => m.from_support} other={thread.full_name} send={(p_body, p_send) => call("admin_reply", { p_member: thread.member_id, p_body, p_send })} />
    </div>
  );
}
