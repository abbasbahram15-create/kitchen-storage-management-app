import { createContext, useContext } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AppError, call, type Company, type Perms } from "./api";
import { isoDay } from "./tools";
import type { Word } from "./words";

/** The company on screen and what this person may do in it. Support has the manager's view. */
export interface Workspace { company: Company; perms: Perms; manager: boolean; support: boolean; base: string; myId: string | null; myName: string }
export const FULL: Perms = { received: 2, used: 2, available: 1, customers: 2, reports: 1, prices: true };
export const WorkspaceContext = createContext<Workspace>(null!);
export const useWorkspace = () => useContext(WorkspaceContext);

export const queryDefaults = {
  staleTime: 10_000,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  retry: (n: number, e: unknown) => n < 2 && e instanceof AppError && e.key === "err.network",
};

/** Reads one of the company's lists. */
export function useList<T>(name: string, args: Record<string, unknown> = {}, enabled = true) {
  const { company } = useWorkspace();
  return useQuery({
    queryKey: [name, company.id, args], enabled, placeholderData: keepPreviousData,
    queryFn: () => call<T>(name, { p_company: company.id, ...args }),
  });
}
/** What is wrong with the day of an entry. The server allows a day's slack for time zones; only this device knows what today is here. */
export const dateProblem = (day: string): Word | null => (!day ? "err.date_empty" : day < "2000" ? "err.year" : day > isoDay() ? "err.date" : null);
export const useSend = () => {
  const { company } = useWorkspace();
  return async <T,>(name: string, args: Record<string, unknown>) => {
    const wrong = typeof args.p_on === "string" && dateProblem(args.p_on);
    if (wrong) throw new AppError(wrong);
    return call<T>(name, { p_company: company.id, ...args });
  };
};
