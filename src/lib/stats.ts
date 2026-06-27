import { DrinkCategory, DrinkEvent } from "../types";

export function dayKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

export function isSameDay(iso: string, day: Date): boolean {
  return dayKey(new Date(iso)) === dayKey(day);
}

export interface DayStats {
  volumeMl: number;
  drinkCount: number;
  brewCount: number;
  costEur: number;
  lastEntryTime: string | null;
}

export function statsForDay(events: DrinkEvent[], day: Date): DayStats {
  const todays = events.filter((e) => isSameDay(e.time, day));
  let volumeMl = 0, costEur = 0, brewCount = 0;
  let last: string | null = null;
  for (const e of todays) {
    volumeMl += e.volume_ml;
    costEur += e.cost_eur;
    if (e.category === "loser_tee" || e.category === "beuteltee") brewCount++;
    if (!last || e.time > last) last = e.time;
  }
  return { volumeMl, drinkCount: todays.length, brewCount, costEur, lastEntryTime: last };
}

export function hourlyVolumes(events: DrinkEvent[], day: Date): number[] {
  const buckets = new Array(24).fill(0) as number[];
  for (const e of events) {
    if (!isSameDay(e.time, day)) continue;
    buckets[new Date(e.time).getHours()] += e.volume_ml;
  }
  return buckets;
}

export interface DaySeriesPoint {
  label: string;
  date: Date;
  volumeMl: number;
  costEur: number;
}

export function daySeries(events: DrinkEvent[], days: number): DaySeriesPoint[] {
  const byDay = new Map<string, { v: number; c: number; d: Date }>();
  for (const e of events) {
    const d = new Date(e.time);
    const k = dayKey(d);
    const cur = byDay.get(k) ?? { v: 0, c: 0, d };
    cur.v += e.volume_ml;
    cur.c += e.cost_eur;
    byDay.set(k, cur);
  }

  const fmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit" });
  const fmtMonth = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit" });

  if (days === 0) {
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a < b ? -1 : 1)
      .map(([, v]) => ({
        label: fmtMonth.format(v.d),
        date: v.d,
        volumeMl: v.v,
        costEur: v.c
      }));
  }

  const out: DaySeriesPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    const cur = byDay.get(k) ?? { v: 0, c: 0 };
    out.push({
      label: days > 14 ? fmtMonth.format(d) : fmt.format(d),
      date: d,
      volumeMl: cur.v,
      costEur: cur.c
    });
  }
  return out;
}

export interface CategoryBreakdown {
  category: DrinkCategory;
  volumeMl: number;
  costEur: number;
  count: number;
  fraction: number;
}

export function categoryBreakdown(events: DrinkEvent[]): CategoryBreakdown[] {
  const map = new Map<DrinkCategory, { v: number; c: number; n: number }>();
  let total = 0;
  for (const e of events) {
    const cur = map.get(e.category) ?? { v: 0, c: 0, n: 0 };
    cur.v += e.volume_ml;
    cur.c += e.cost_eur;
    cur.n++;
    map.set(e.category, cur);
    total += e.volume_ml;
  }
  return Array.from(map.entries())
    .map(([category, v]) => ({
      category, volumeMl: v.v, costEur: v.c, count: v.n,
      fraction: total > 0 ? v.v / total : 0
    }))
    .sort((a, b) => b.volumeMl - a.volumeMl);
}

export interface GoalStats {
  achieved: number;
  partial: number;
  missed: number;
  total: number;
  rate: number;
  streak: number;
  bestDay: { date: Date; volumeMl: number } | null;
  worstDay: { date: Date; volumeMl: number } | null;
}

export function goalStats(events: DrinkEvent[], zielMl: number, days: number): GoalStats {
  const series = daySeries(events, days === 0 ? 0 : days);
  const active = series.filter((p) => p.volumeMl > 0);

  let achieved = 0, partial = 0, missed = 0;
  let best: DaySeriesPoint | null = null;
  let worst: DaySeriesPoint | null = null;

  for (const p of active) {
    const r = p.volumeMl / zielMl;
    if (r >= 1) achieved++;
    else if (r >= 0.5) partial++;
    else missed++;
    if (!best || p.volumeMl > best.volumeMl) best = p;
    if (!worst || p.volumeMl < worst.volumeMl) worst = p;
  }

  let streak = 0;
  const byDay = new Map<string, number>();
  for (const e of events) byDay.set(dayKey(new Date(e.time)), (byDay.get(dayKey(new Date(e.time))) ?? 0) + e.volume_ml);
  for (let i = 0; i <= 365; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const v = byDay.get(dayKey(d)) ?? 0;
    if (v >= zielMl) streak++;
    else break;
  }

  return {
    achieved, partial, missed, total: active.length,
    rate: active.length > 0 ? achieved / active.length : 0,
    streak,
    bestDay: best ? { date: best.date, volumeMl: best.volumeMl } : null,
    worstDay: worst ? { date: worst.date, volumeMl: worst.volumeMl } : null
  };
}

export interface DayGroup<T> {
  key: string;
  date: Date;
  items: T[];
}

export interface PeriodGroup<T> {
  label: string;
  days: DayGroup<T>[];
}

function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const wd = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - wd);
  return x;
}

export function groupByPeriod<T extends { time: string }>(items: T[]): PeriodGroup<T>[] {
  const sorted = [...items].sort((a, b) => (a.time < b.time ? 1 : -1));
  const byDay = new Map<string, T[]>();
  for (const it of sorted) {
    const k = dayKey(new Date(it.time));
    const list = byDay.get(k) ?? [];
    list.push(it);
    byDay.set(k, list);
  }

  const today = new Date();
  const todayKey = dayKey(today);
  const yest = new Date(today); yest.setDate(yest.getDate() - 1);
  const yestKey = dayKey(yest);
  const thisMon = mondayOf(today);
  const lastMon = new Date(thisMon); lastMon.setDate(lastMon.getDate() - 7);
  const mf = new Intl.DateTimeFormat("de-DE", { month: "long", year: "numeric" });

  const groups: PeriodGroup<T>[] = [];
  const idx = new Map<string, PeriodGroup<T>>();

  for (const [k, list] of byDay) {
    const date = new Date(k + "T12:00:00");
    let label: string;
    if (k === todayKey) label = "Heute";
    else if (k === yestKey) label = "Gestern";
    else if (date >= thisMon) label = "Diese Woche";
    else if (date >= lastMon) label = "Letzte Woche";
    else label = mf.format(date);

    let g = idx.get(label);
    if (!g) { g = { label, days: [] }; idx.set(label, g); groups.push(g); }
    g.days.push({ key: k, date, items: list });
  }
  return groups;
}
