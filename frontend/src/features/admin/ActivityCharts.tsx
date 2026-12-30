import { useState } from "react";
import {
  dateLabel,
  modes,
  quantity,
  type Overview,
  type QueryDay,
  type Mode,
} from "./dashboardData";

function columns(series: QueryDay[]) {
  const step = series.length === 90 ? 7 : series.length === 30 ? 3 : 1;
  return Array.from({ length: Math.ceil(series.length / step) }, (_, index) => {
    const rows = series.slice(index * step, (index + 1) * step);
    const last = rows[rows.length - 1];
    const from = dateLabel(rows[0].date);
    const to = dateLabel(last.date);
    return {
      date: last.date,
      range: from === to ? from : from + " – " + to,
      label: step === 1 ? from : to,
      value: rows.reduce((n, r) => n + r.total, 0),
    };
  });
}
export function QueryChart({ queries }: { queries: Overview["queries"] }) {
  const bars = columns(queries.series);
  const [selected, setSelected] = useState<number | null>(null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const intervals = Math.min(4, max);
  const step = Math.ceil(max / intervals);
  const shown = selected === null ? null : bars[selected];
  return (
    <section className="pe-panel pe-chart">
      <div className="pe-panel-title">
        <h2>Consultas de deuda</h2>
        <span>
          {queries.series.length === 7
            ? "Por día"
            : queries.series.length === 30
              ? "Cada 3 días"
              : "Cada 7 días"}
        </span>
      </div>
      {queries.count === 0 ? (
        <div className="pe-empty">
          No se registraron consultas en este período.
        </div>
      ) : (
        <>
          <div className="pe-graph">
            <div className="pe-grid" aria-hidden="true">
              {Array.from({ length: intervals + 1 }, (_, idx) => (
                <div key={idx}>
                  <span>{quantity((intervals - idx) * step)}</span>
                </div>
              ))}
            </div>
            <div className="pe-bars" onMouseLeave={() => setSelected(null)}>
              {bars.map((bar, i) => (
                <button
                  key={bar.date}
                  type="button"
                  aria-label={
                    bar.range + ": " + quantity(bar.value) + " consultas"
                  }
                  onFocus={() => setSelected(i)}
                  onBlur={() => setSelected(null)}
                  onClick={() => setSelected(i)}
                  onMouseEnter={() => setSelected(i)}
                  data-active={i === selected}
                >
                  <span
                    className="pe-bar"
                    hidden={bar.value === 0}
                    style={{
                      height: (bar.value / (step * intervals)) * 100 + "%",
                    }}
                  />
                  <span className="pe-axis" aria-hidden="true">
                    {bar.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="pe-legend" aria-live="polite">
            <i />
            {shown ? shown.range : "Total del período"}
            <b>{quantity(shown?.value ?? queries.count)}</b>
          </div>
        </>
      )}
    </section>
  );
}
export function ModeChart({ payments }: { payments: Overview["payments"] }) {
  const n = payments.count;
  const share = n ? (payments.modes.TOTAL_DEBT.count / n) * 100 : 0;
  return (
    <section className="pe-panel pe-mode">
      <div className="pe-panel-title">
        <h2>Modalidad de pago</h2>
      </div>
      <div
        className="pe-donut"
        style={{
          background: n
            ? "conic-gradient(var(--blue) 0 " +
              share +
              "%,var(--teal) " +
              share +
              "% 100%)"
            : "#e7eef5",
        }}
      >
        <div>
          <b>{quantity(n)}</b>
          <span>{n === 1 ? "pago" : "pagos"}</span>
        </div>
      </div>
      {n ? (
        (Object.keys(modes) as Mode[]).map((key) => {
          const x = payments.modes[key];
          return (
            <div key={key} className="pe-legend">
              <i className={key === "OVERDUE_DEBT" ? "pe-green" : ""} />
              {modes[key]}
              <b>{quantity(x.count)}</b>
              <span>
                {(x.count / n).toLocaleString("es-CL", {
                  style: "percent",
                  maximumFractionDigits: 1,
                })}
              </span>
            </div>
          );
        })
      ) : (
        <p className="pe-no-payments">Sin pagos confirmados en este período.</p>
      )}
    </section>
  );
}
