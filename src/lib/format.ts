// Formatierung im deutschen Format.

const nfMl = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const nfEur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const tf = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const dfShort = new Intl.DateTimeFormat("de-DE", {
  weekday: "short", day: "2-digit", month: "2-digit", year: "numeric"
});

export const fmtMl = (v: number) => nfMl.format(Math.round(v)) + " ml";
export const fmtEur = (v: number) => nfEur.format(v);
export const fmtTime = (iso: string) => tf.format(new Date(iso));
export const fmtDateShort = (d: Date) => dfShort.format(d);

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Gute Nacht!";
  if (h < 11) return "Guten Morgen!";
  if (h < 17) return "Guten Tag!";
  return "Guten Abend!";
}

export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes())
  );
}
