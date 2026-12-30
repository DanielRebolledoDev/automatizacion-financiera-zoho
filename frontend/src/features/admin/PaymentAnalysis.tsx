import { useState } from "react";
import {
  InfoOutlined,
  TrendingUpRounded,
  TrendingDownRounded,
} from "@mui/icons-material";
import { formatCurrency } from "../../shared/utils/formatCurrency";
import {
  modes,
  dateLabel,
  quantity,
  type Mode,
  type Overview,
  type PaymentFlow,
} from "./dashboardData";
import "./analysis.css";

const labels = { all: "Todos", ...modes };
const categories = [
  ["confirmed", "Confirmados", "#198574"],
  ["open", "En curso", "#228ac7"],
  ["cancelled", "Cancelados", "#8599ad"],
  ["expired", "Expirados", "#c38520"],
  ["failed", "Fallidos", "#c64b5b"],
  ["review", "En revisión", "#8064bd"],
] as const;
const percent = (ratio: number) =>
  ratio.toLocaleString("es-CL", { style: "percent", maximumFractionDigits: 1 });
const average = (group: { amount: number; count: number }) =>
  group.count ? Math.round(group.amount / group.count) : null;

function Split({ row }: { row: PaymentFlow }) {
  return (
    <section className="pe-panel pa-box pa-split">
      <h2>Estado de los cobros</h2>
      <div className="pa-stacked" aria-hidden="true">
        {row.created > 0 &&
          categories.map(([key, , color]) => (
            <span key={key} style={{ flexGrow: row[key], background: color }} />
          ))}
      </div>
      <div className="pa-list">
        {categories.map(([key, label, color]) => (
          <div key={key}>
            <i style={{ background: color }} />
            {label}
            <strong>{quantity(row[key])}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
type ComparisonRow = {
  label: string;
  value: number | null;
  base: number | null;
  money?: boolean;
};
function Change({
  value,
  base,
}: {
  value: number | null;
  base: number | null;
}) {
  if (value === null || base === null || base === 0)
    return <span className="pa-flat">—</span>;
  const delta = (value - base) / base;
  if (!delta) return <span className="pa-flat">0 %</span>;
  const up = delta > 0;
  const Icon = up ? TrendingUpRounded : TrendingDownRounded;
  return (
    <span className={up ? "pa-up" : "pa-down"}>
      <Icon fontSize="inherit" />
      {up ? "+" : "−"}
      {percent(Math.abs(delta))}
    </span>
  );
}
function Comparison({ data }: { data: Overview }) {
  const { previous, firstQueryDay } = data.analysis;
  const rows: ComparisonRow[] = [
    {
      label: "Pagos confirmados",
      value: data.payments.count,
      base: previous.payments.count,
    },
    {
      label: "Clientes que pagaron",
      value: data.payments.customers,
      base: previous.payments.customers,
    },
    {
      label: "Monto confirmado",
      value: data.payments.amount,
      base: previous.payments.amount,
      money: true,
    },
    {
      label: "Pago promedio",
      value: average(data.payments),
      base: average(previous.payments),
      money: true,
    },
    {
      label: "Consultas de deuda",
      value: data.queries.count,
      base: previous.queries?.count ?? null,
    },
    {
      label: "RUT distintos",
      value: data.queries.distinct,
      base: previous.queries?.distinct ?? null,
    },
  ];
  return (
    <section className="pe-panel pe-table-card pa-comparison">
      <div className="pe-panel-title">
        <h2>Comparación con el período anterior</h2>
        <span>CLP</span>
      </div>
      <table
        className="pe-table pe-small"
        aria-label="Comparación de pagos según fecha de confirmación y de consultas"
      >
        <thead>
          <tr>
            <th>Indicador</th>
            <th>
              Actual{" "}
              <small>
                {dateLabel(data.from)} – {dateLabel(data.to)}
              </small>
            </th>
            <th>
              Anterior{" "}
              <small>
                {dateLabel(previous.from)} – {dateLabel(previous.to)}
              </small>
            </th>
            <th>Variación</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, value, base, money }) => {
            const format = money ? formatCurrency : quantity;
            return (
              <tr key={label}>
                <td>{label}</td>
                <td data-label="Actual">
                  <strong>{value !== null ? format(value) : "—"}</strong>
                </td>
                <td data-label="Anterior">
                  {base !== null ? format(base) : money ? "—" : "Sin historial"}
                </td>
                <td data-label="Variación">
                  <Change value={value} base={base} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="pe-copy">
        <p>
          Los pagos se agrupan por fecha de confirmación. Hoy aún está en curso.
          El período anterior abarca del {dateLabel(previous.from, true)} al{" "}
          {dateLabel(previous.to, true)}.
        </p>
        <p>
          {firstQueryDay
            ? "Primera consulta registrada: " +
              dateLabel(firstQueryDay, true) +
              ". "
            : "Aún no hay consultas registradas. "}
          Sin base de comparación o con un valor anterior de cero, la variación
          se muestra como «—».
        </p>
      </div>
    </section>
  );
}

export function PaymentAnalysis({ data }: { data: Overview }) {
  const [mode, setMode] = useState<Mode | "all">("all");
  const row = data.analysis.created[mode];
  const rate = row.created ? row.confirmed / row.created : null;
  return (
    <>
      <section className="pe-panel pa-flow">
        <div className="pa-filter">
          <div>
            <h2>Cobros iniciados</h2>
            <p>Según fecha de creación</p>
          </div>
          <div
            className="pe-segments"
            role="group"
            aria-label="Filtrar cobros por modalidad"
          >
            {(Object.keys(labels) as (Mode | "all")[]).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={mode === key}
                onClick={() => setMode(key)}
              >
                {labels[key]}
              </button>
            ))}
          </div>
        </div>
        <div className="pa-pair">
          <div className="pa-box pa-rate">
            <div
              className="pa-ring"
              aria-hidden="true"
              style={{
                background:
                  rate == null
                    ? "#e2eaf1"
                    : "conic-gradient(var(--teal) " +
                      rate * 100 +
                      "%,#e2eaf1 0)",
              }}
            >
              <div>{rate === null ? "—" : percent(rate)}</div>
            </div>
            <div aria-live="polite">
              <h2>Tasa de pago</h2>
              {rate === null ? (
                <p>No hubo cobros de esta modalidad en el período.</p>
              ) : (
                <>
                  <b>
                    {quantity(row.confirmed)} de {quantity(row.created)}
                  </b>
                  <p>
                    Se confirmó el {percent(rate)} de los cobros iniciados en el
                    período.
                  </p>
                </>
              )}
            </div>
          </div>
          <Split row={row} />
        </div>
        <div className="pa-info">
          <InfoOutlined fontSize="small" />
          <p>
            Cada cobro cuenta una vez, aunque incluya varias facturas. Los
            cobros en curso pueden cambiar el resultado. El filtro de modalidad
            solo se aplica a esta sección.
          </p>
        </div>
      </section>
      <Comparison data={data} />
    </>
  );
}
