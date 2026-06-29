// Ui.tsx — Wiederverwendbare UI-Komponenten

import { ReactNode } from "react";

// ---- ProgressBar ----
export function ProgressBar({ fraction, tint }: { fraction: number; tint?: string }) {
  const pct = Math.min(100, Math.max(0, Math.round(fraction * 100)));
  return (
    <div className="progress-bar">
      <div
        className="progress-fill"
        style={{ width: pct + "%", background: tint ?? "var(--accent)" }}
      />
    </div>
  );
}

// ---- StatCard ----
export function StatCard(props: {
  icon: string;
  iconTint?: string;
  label: string;
  value: string;
  sub?: ReactNode;
}) {
  return (
    <div className="card stat-card">
      <div className="stat-body">
        <div className="stat-label">{props.label}</div>
        <div className="stat-value">{props.value}</div>
        {props.sub && <div className="stat-sub">{props.sub}</div>}
      </div>
    </div>
  );
}

// ---- BarChart ----
export function BarChart(props: {
  bars: { label: string; value: number }[];
  labelEvery?: number;
  unit?: string;
  goalLine?: number;
}) {
  const { bars, labelEvery = 1, unit = "", goalLine } = props;
  if (bars.length === 0) return <p className="empty">Keine Daten.</p>;
  const max = Math.max(...bars.map((b) => b.value), goalLine ?? 0, 1);
  return (
    <div className="chart">
      {/* Plot-Fläche mit fester Höhe — Balken & Ziellinie leben NUR hier drin */}
      <div className="chart-plot">
        {goalLine && (
          <div
            className="chart-goal"
            style={{ bottom: (goalLine / max) * 100 + "%" }}
            title={"Ziel: " + goalLine + " " + unit}
          />
        )}
        <div className="chart-bars" aria-label="Balkendiagramm">
          {bars.map((b, i) => (
            <div
              key={i}
              className="chart-bar"
              style={{ height: (b.value / max) * 100 + "%" }}
              title={b.value + " " + unit}
            />
          ))}
        </div>
      </div>
      {/* Achsen-Zeile: eigene feste Höhe, separater Layoutfluss — beeinflusst die Balken nie.
          Leere Zellen halten die Spaltenausrichtung exakt unter den passenden Balken. */}
      <div className="chart-axis" aria-hidden="true">
        {bars.map((b, i) => (
          <div key={i} className="chart-axis-cell">
            {i % labelEvery === 0 ? b.label : ""}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- Modal ----
export function Modal(props: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={props.title}>
        <div className="modal-head">
          <h2>{props.title}</h2>
          <button className="icon-btn" onClick={props.onClose} aria-label="Schließen">
            <svg xmlns="http://www.w3.org/2000/svg" width={20} height={20} viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>
        <div className="modal-body">{props.children}</div>
      </div>
    </div>
  );
}
