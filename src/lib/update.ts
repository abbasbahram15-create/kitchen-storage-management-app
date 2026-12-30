import { useEffect, useState } from "react";
import { BUILD, onRefusal } from "./api";

async function publishedBuild(): Promise<number> {
  const res = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
  return res.ok ? Number((await res.json()).build) || 0 : 0;
}

/** True as soon as a newer version is published, or the server refuses this one. */
export function useUpdateNeeded() {
  const [needed, setNeeded] = useState(false);
  useEffect(() => {
    if (import.meta.env.DEV) return;
    const check = () => {
      if (document.visibilityState === "visible") publishedBuild().then((b) => b > BUILD && setNeeded(true), () => {});
    };
    check();
    const timer = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    const off = onRefusal((key) => key === "err.update" && setNeeded(true));
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); off(); };
  }, []);
  return needed;
}
