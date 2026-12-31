import { useEffect, useState } from "react";
import { BUILD, onRefusal } from "./api";

async function publishedBuild(): Promise<number> {
  const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
  return res.ok ? Number((await res.json()).build) || 0 : 0;
}

/** True when a newer version is published, or the server refuses this one. The server is asked for data every
 *  minute and says so by itself, so the site is asked only now and then: its free plan counts every request. */
export function useUpdateNeeded() {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const check = () => {
      if (document.visibilityState === "visible") publishedBuild().then((b) => b > BUILD && setNeeded(true), () => {});
    };
    check();
    const timer = setInterval(check, 600_000);
    document.addEventListener("visibilitychange", check);
    const off = onRefusal((key) => key === "err.update" && setNeeded(true));
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); off(); };
  }, []);
  return needed;
}
