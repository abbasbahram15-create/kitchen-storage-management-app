// The preview keeps nothing: every visit starts from the same sample data, and frames that forbid storage work too.
for (const name of ["localStorage", "sessionStorage"]) {
  const hidden = (value: unknown) => ({ value, enumerable: false });
  const box: Record<string, string> = Object.create({}, {
    getItem: hidden((k: string) => (Object.hasOwn(box, k) ? box[k] : null)),
    setItem: hidden((k: string, v: string) => { box[k] = String(v); }),
    removeItem: hidden((k: string) => { delete box[k]; }),
  });
  Object.defineProperty(window, name, { value: box, configurable: true });
}
// Files cannot be saved from here, so the app's own way of handing a file to the Android app only says so.
export const toShell = (message: object) => { if (parent !== window) parent.postMessage({ kitchen: message }, "*"); };
window.AxialAndroid = { postMessage: () => toShell({ note: "excel" }) };
