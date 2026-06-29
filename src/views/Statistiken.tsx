// Statistiken v0.15.0: Donut-Tagesziel, Zeitraum-Buttons, Kategorie-Breakdown.
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { BarChart } from "../components/Ui";
import { db } from "../db/db";
import { isActive } from "../db/repository";
import { fmtEur, fmtMl } from "../lib/format";
import { categoryBreakdown, daySeries, goalStats, isSameDay } from "../lib/stats";
import { CATEGORY_LABEL, DrinkCategory } from "../types";

const RANGES: { label: string; days: number }[] = [
  { label: "7 T", days: 7 },
  { label: "30 T", days: 30 },
  { label: "90 T", days: 90 },
  { label: "Alles", days: 0 }
];

const CATEGORY_COLOR: Record<DrinkCategory, string> = {
  wasser:    "var(--tint-blue)",
  kaffee:    "var(--tint-coffee)",
  loser_tee: "var(--accent)",
  beuteltee: "var(--tint-purple)",
  sonstiges: "var(--tint-gold)"
};

const df = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

type RangeMode = "heute" | number;

// Ruhige Tagesziel-Zusammenfassung statt Hero-Ring:
// schlanke, segmentierte Leiste + Legende, kein dramatisches Show-Element.
function DonutChart(props: { events: import("../types").DrinkEvent[]; ziel: number }) {
  const { events, ziel } = props;

  const grouped = new Map<DrinkCategory, number>();
  for (const e of events) grouped.set(e.category, (grouped.get(e.category) ?? 0) + e.volume_ml);
  const segments = Array.from(grouped.entries())
    .map(([cat, ml]) => ({ cat, ml }))
    .sort((a, b) => b.ml - a.ml);

  const totalMl = segments.reduce((a, s) => a + s.ml, 0);
  const pct = ziel > 0 ? Math.min(1, totalMl / ziel) : 0;
  const pctDisplay = Math.round(pct * 100);

  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <span style={{ fontSize: "0.95rem", fontWeight: 600 }}>
          {fmtMl(totalMl)} <span className="muted" style={{ fontWeight: 400 }}>/ {fmtMl(ziel)}</span>
        </span>
        <span className="muted" style={{ fontSize: "0.82rem" }}>{pctDisplay} %</span>
      </div>
      <div style={{ display: "flex", height: 6, borderRadius: 4, overflow: "hidden", background: "var(--hairline)" }}
        role="img" aria-label={"Tagesziel " + pctDisplay + " %"}>
        {segments.map(s => (
          <div key={s.cat} style={{
            width: (ziel > 0 ? Math.min(s.ml / ziel, 1) * 100 : 0) + "%",
            background: CATEGORY_COLOR[s.cat],
            transition: "width 0.4s ease"
          }} />
        ))}
      </div>
      {segments.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 12 }}>
          {segments.map(s => (
            <div key={s.cat} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.8rem" }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: CATEGORY_COLOR[s.cat], flexShrink: 0 }} />
              <span className="muted">{CATEGORY_LABEL[s.cat]}</span>
              <span>{fmtMl(s.ml)}</span>
            </div>
          ))}
        </div>
      )}
      {segments.length === 0 && <p className="muted" style={{ fontSize: "0.88rem" }}>Heute noch keine Einträge.</p>}
    </div>
  );
}

export function Statistiken() {
  const [mode, setMode] = useState<RangeMode>("heute");
  const events = (useLiveQuery(() => db.events.toArray(), []) ?? []).filter(isActive);
  const settings = useLiveQuery(() => db.settings.get("main"), []);
  const ziel = settings?.tagesziel_ml ?? 2000;
  const todayEvents = events.filter(e => isSameDay(e.time, new Date()));

  const days = mode === "heute" ? 1 : RANGES[mode as number].days;
  const cutoff = mode === "heute"
    ? (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); })()
    : (days > 0 ? (() => { const d = new Date(); d.setDate(d.getDate() - days); return d.toISOString(); })() : null);
  const filtered = cutoff ? events.filter(e => e.time >= cutoff) : events;

  const series = daySeries(filtered, mode === "heute" ? 1 : days);
  const breakdown = categoryBreakdown(filtered);
  const goal = goalStats(filtered, ziel, mode === "heute" ? 1 : days);

  const totalMl = filtered.reduce((a, e) => a + e.volume_ml, 0);
  const totalEur = filtered.reduce((a, e) => a + e.cost_eur, 0);
  const activeDays = series.filter(p => p.volumeMl > 0).length;
  const avgMl = activeDays > 0 ? totalMl / activeDays : 0;

  const rangeLabel = mode === "heute" ? "Heute" : (days === 0 ? "gesamten Zeitraum" : "letzten " + days + " Tage");

  return (
    <div className="view">
      <div className="view-head">
        <div>
          <h1>Statistiken</h1>
          <p className="muted">Analyse: {rangeLabel}</p>
        </div>
        <div className="seg-row">
          <button className={"seg" + (mode === "heute" ? " seg-active" : "")} onClick={() => setMode("heute")}>Heute</button>
          {RANGES.map((r, i) => (
            <button key={r.label} className={"seg" + (mode === i ? " seg-active" : "")} onClick={() => setMode(i)}>{r.label}</button>
          ))}
        </div>
      </div>

      <section className="card">
        <div className="card-head">
          <h2>Tagesziel</h2>
          <span className="muted" style={{ fontSize: "0.82rem" }}>Heute &middot; {fmtMl(ziel)} Ziel</span>
        </div>
        <DonutChart events={todayEvents} ziel={ziel} />
      </section>

      <div className="stat-grid">
        <div className="card stat-card">
          <div className="stat-body">
            <div className="stat-label">Gesamtmenge</div>
            <div className="stat-value">{fmtMl(totalMl)}</div>
            <div className="stat-sub">&#216; {fmtMl(avgMl)} / aktivem Tag</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-body">
            <div className="stat-label">Kosten</div>
            <div className="stat-value">{fmtEur(totalEur)}</div>
            <div className="stat-sub">{activeDays > 0 ? "&#216; " + fmtEur(totalEur / activeDays) + " / Tag" : "-"}</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-body">
            <div className="stat-label">Tagesziel erreicht</div>
            <div className="stat-value">{goal.achieved} / {goal.total}</div>
            <div className="stat-sub">{goal.total > 0 ? Math.round(goal.rate * 100) + " % der aktiven Tage" : "Noch keine Daten"}</div>
          </div>
        </div>
        <div className="card stat-card">
          <div className="stat-body">
            <div className="stat-label">Aktuelle Streak</div>
            <div className="stat-value">{goal.streak} {goal.streak === 1 ? "Tag" : "Tage"}</div>
            <div className="stat-sub">Tagesziel in Folge</div>
          </div>
        </div>
      </div>

      {goal.total > 0 && (
        <section className="card">
          <div className="card-head"><h2>Tagesziel-Analyse</h2></div>
          <div className="goal-bars">
            <GoalBar label="Erreicht >= 100 %" value={goal.achieved} total={goal.total} tint="var(--accent)" />
            <GoalBar label="Knapp 50-99 %" value={goal.partial} total={goal.total} tint="var(--tint-gold)" />
            <GoalBar label="Verfehlt < 50 %" value={goal.missed} total={goal.total} tint="var(--muted)" />
          </div>
          {(goal.bestDay || goal.worstDay) && (
            <div className="goal-extremes">
              {goal.bestDay && (
                <div className="goal-extreme">
                  <span className="muted small-label">Bester Tag</span>
                  <strong>{df.format(goal.bestDay.date)}</strong>
                  <span className="muted">{fmtMl(goal.bestDay.volumeMl)}</span>
                </div>
              )}
              {goal.worstDay && goal.worstDay.volumeMl !== goal.bestDay?.volumeMl && (
                <div className="goal-extreme">
                  <span className="muted small-label">Schwaechster Tag</span>
                  <strong>{df.format(goal.worstDay.date)}</strong>
                  <span className="muted">{fmtMl(goal.worstDay.volumeMl)}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {breakdown.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Nach Kategorie</h2></div>
          <div className="breakdown-list">
            {breakdown.map(b => (
              <div key={b.category} className="breakdown-row">
                <div className="breakdown-meta">
                  <span className="breakdown-dot" style={{ background: CATEGORY_COLOR[b.category] }} />
                  <span className="breakdown-name">{CATEGORY_LABEL[b.category]}</span>
                  <span className="muted breakdown-count">{b.count}&times;</span>
                  <span className="breakdown-vol">{fmtMl(b.volumeMl)}</span>
                  <span className="muted breakdown-pct">{Math.round(b.fraction * 100)} %</span>
                  {b.costEur > 0 && <span className="muted breakdown-cost">{fmtEur(b.costEur)}</span>}
                </div>
                <div className="breakdown-bar-track">
                  <div className="breakdown-bar-fill" style={{ width: (b.fraction * 100) + "%", background: CATEGORY_COLOR[b.category] }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {mode !== "heute" && (
        <section className="card">
          <div className="card-head"><h2>Trinkmenge pro Tag (ml)</h2></div>
          {series.length === 0
            ? <p className="empty">Keine Daten im gewaehlten Zeitraum.</p>
            : <BarChart
                bars={series.map(p => ({ label: p.label, value: Math.round(p.volumeMl) }))}
                labelEvery={days === 0 ? Math.max(1, Math.ceil(series.length / 20)) : days > 30 ? 7 : days > 14 ? 3 : 1}
                unit="ml"
                goalLine={ziel}
              />
          }
        </section>
      )}

      {mode !== "heute" && totalEur > 0 && (
        <section className="card">
          <div className="card-head"><h2>Kosten pro Tag (EUR)</h2></div>
          <BarChart
            bars={series.map(p => ({ label: p.label, value: Math.round(p.costEur * 100) / 100 }))}
            labelEvery={days === 0 ? Math.max(1, Math.ceil(series.length / 20)) : days > 30 ? 7 : days > 14 ? 3 : 1}
            unit="EUR"
          />
        </section>
      )}
    </div>
  );
}

function GoalBar(props: { label: string; value: number; total: number; tint: string }) {
  const pct = props.total > 0 ? (props.value / props.total) * 100 : 0;
  return (
    <div className="goal-bar-row">
      <span className="goal-bar-label muted">{props.label}</span>
      <div className="goal-bar-track">
        <div className="goal-bar-fill" style={{ width: pct + "%", background: props.tint }} />
      </div>
      <span className="goal-bar-val">{props.value} T</span>
    </div>
  );
}
