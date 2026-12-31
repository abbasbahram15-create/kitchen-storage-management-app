import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BUILD, call, onRefusal, type Config } from "./api";
import { apkVersion } from "./tools";

/** What the starter (site/start.js) was told, so the first page does not have to ask again. */
declare global { interface Window { axialStart?: { config: Config; at: number } } }

/** The owner's settings that everyone may see. Asked again now and then, which is also how a newer version is noticed. */
export const useConfig = () => useQuery({
  queryKey: ["config"], queryFn: () => call<Config>("public_config"), staleTime: 300_000, refetchInterval: 600_000,
  initialData: window.axialStart?.config, initialDataUpdatedAt: window.axialStart?.at,
});

/** True when a newer version is out, or the server refuses this one. A reload is enough: the starter always asks
 *  which version is current. */
export function useUpdateNeeded(config?: Config) {
  const [refused, setRefused] = useState(false);
  useEffect(() => onRefusal((key) => key === "err.update" && setRefused(true)), []);
  return refused || (config?.build ?? 0) > BUILD;
}

/** Where people open the app on a computer. The Android app has no address of its own to go by. */
export const useSite = () => useConfig().data?.site || (apkVersion === null ? location.origin + location.pathname : "");
