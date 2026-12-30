// Drawn on a 24 grid with one stroke weight.
const paths = {
  overview: "M4 20V10M10 20V4M16 20v-8M21 20H3",
  received: "M3 8h18v12H3zM3 8l2-4h14l2 4M12 11v6M9 14.5l3 3 3-3",
  used: "M4 10h16v4a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7zM2 10h20M8 6.5c0-1.5 1-1.5 1-3M12 6.500c0-1.5 1-1.5 1-3M16 6.500c0-1.5 1-1.5 1-3",
  available: "M2 7h20M4 7l1.5 11a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2L20 7M5 13h14",
  customers: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.300a3.5 3.5 0 0 1 0 6.400M18 14.200a6.5 6.5 0 0 1 3.5 5.8",
  users: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21a7.5 7.5 0 0 1 15 0",
  history: "M4 4v5h5M4.5 9A8.5 8.5 0 1 1 3.5 13M12 8v5l3.5 2",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5",
  help: "M4 5h16v11H9l-5 4zM9.7 9a2.3 2.3 0 1 1 3 2.200c-.5.2-.7.5-.7 1M12 13.700v.1",
  more: "M5 12h.010M12 12h.010M19 12h.01", close: "M6 6l12 12M18 6 6 18", plus: "M12 5v14M5 12h14", edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", eye: "M2 12s3.5-6.5 10-6.500S22 12 22 12s-3.5 6.5-10 6.500S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "eye-off": "M4 4l16 16M9.5 5.800A10 10 0 0 1 12 5.500c6.5 0 10 6.5 10 6.500a17 17 0 0 1-3 3.700M6 7.500A16 16 0 0 0 2 12s3.5 6.5 10 6.500a10 10 0 0 0 4-.8",
  alert: "M12 3 2 20h20zM12 10v4M12 17v.01", check: "M4 12.500l5 5L20 6.5", copy: "M9 9h11v11H9zM5 15H4V4h11v1", key: "M8 15a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 11h9v4M17 11v3", lock: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3",
  companies: "M4 21V4h10v17M14 9h6v12M2 21h20M7 8h4M7 12h4M7 16h4", codes: "M3 7h18v4a2 2 0 0 0 0 3v3H3v-3a2 2 0 0 0 0-3zM14 7v2M14 12v1M14 16v1", messages: "M4 5h16v11H9l-5 4z", signout: "M14 4H5v16h9M10 12h11M18 9l3 3-3 3",
  download: "M12 4v11M7.5 11l4.5 4.5 4.5-4.500M4 20h16", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5", language: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18", back: "M15 5l-7 7 7 7", table: "M3 5h18v14H3zM3 10h18M3 14.500h18M9 5v14", phone: "M5 4h4l2 5-2.5 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z", mail: "M3 6h18v12H3zM3 7l9 6 9-6",
};
export type IconName = keyof typeof paths;
const FLIP = new Set<IconName>(["back", "signout"]);
export const Icon = ({ name }: { name: IconName }) => (
  <svg className={FLIP.has(name) ? "icon flip" : name === "more" ? "icon dots" : "icon"} viewBox="0 0 24 24" aria-hidden><path d={paths[name]} /></svg>
);
/** The mark: a gastronorm pan, the steel tray every canteen measures its food in. */
export const Logo = () => (
  <span className="logo"><svg viewBox="0 0 32 32" aria-hidden><path d="M2 8h28v4h-2l-2 11a4 4 0 0 1-4 3H10a4 4 0 0 1-4-3L4 12H2z" fill="currentColor" /><path d="M7.3 17h17.400l-1 5.500a2 2 0 0 1-2 1.500H10.300a2 2 0 0 1-2-1.500z" fill="var(--turmeric)" /></svg><b dir="ltr">AxialKitchen</b></span>
);
/** A pan filled to `level` (0 to 1). */
export const Pan = ({ level, tone = "ok" }: { level: number; tone?: "ok" | "low" | "out" }) => {
  const f = Math.max(0, Math.min(1, level));
  const top = 78 - 64 * f; // food surface
  const x = (y: number) => 9 + ((y - 14) / 64) * 7; // the walls slope in
  return (
    <svg className={`pan pan-${tone}`} viewBox="0 0 120 86" aria-hidden>
      {f > 0 && <path className="pan-food" d={`M${x(top)} ${top}H${120 - x(top)}L${120 - x(70)} 70a9 9 0 0 1-9 8H${x(70) + 9}a9 9 0 0 1-9-8z`} />}
      <path className="pan-steel" d="M2 8h116M9 10l6 60a10 10 0 0 0 10 9h70a10 10 0 0 0 10-9l6-60" />
    </svg>
  );
};
