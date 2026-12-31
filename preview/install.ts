import { toShell } from "./storage";
export const useInstall = () => () => toShell({ note: "install" });
