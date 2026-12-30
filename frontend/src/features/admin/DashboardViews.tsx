import {
  ArrowForwardRounded,
  ManageSearchRounded,
  PeopleOutlineRounded,
  TaskAltRounded,
  AccountBalanceWalletOutlined,
} from "@mui/icons-material";
import { PaymentAnalysis } from "./PaymentAnalysis";
import { formatCurrency } from "../../shared/utils/formatCurrency";
import { ModeChart, QueryChart } from "./ActivityCharts";
import type { Section } from "./AdminDashboard";
import {
  dateLabel,
  chileTime,
  quantity,
  modes,
  syncStates,
  outcomes,
  type Mode,
  type Overview,
  type Sync,
} from "./dashboardData";

type ViewProps = {
  data: Overview;
  section: Section;
  navigate: (section: Section) => void;
};
const modeKeys = Object.keys(modes) as Mode[];
const outcomeKeys = Object.keys(outcomes) as (keyof typeof outcomes)[];
function Stats({ data }: { data: Overview }) {
  const { queries: q, payments: p } = data;
  const withDebt = q.series.reduce((n, d) => n + d.WITH_DEBT, 0);
  const cards = [
    {
      title: "Consultas de deuda",
      value: quantity(q.count),
      icon: ManageSearchRounded,
      caption: quantity(withDebt) + " con deuda",
      color: "sky",
    },
    {
      title: "RUT distintos",
      value: quantity(q.distinct),
      icon: PeopleOutlineRounded,
      caption: "En las consultas",
      color: "violet",
    },
    {
      title: "Pagos confirmados",
      value: quantity(p.count),
      icon: TaskAltRounded,
      caption:
        quantity(p.customers) +
        (p.customers === 1 ? " cliente único" : " clientes únicos"),
      color: "mint",
    },
    {
      title: "Monto confirmado",
      value: formatCurrency(p.amount),
      icon: AccountBalanceWalletOutlined,
      caption: "Pesos chilenos (CLP)",
      color: "amber",
    },
  ];
  return (
    <div className="pe-kpis">
      {cards.map(({ icon: Icon, title, value, caption, color }) => (
        <section className="pe-panel pe-kpi" key={title}>
          <div>
            <span className={"pe-ico " + color}>
              <Icon />
            </span>
            <h2>{title}</h2>
          </div>
          <b className={value.length > 11 ? "pe-large-number" : undefined}>
            {value}
          </b>
          <p>{caption}</p>
        </section>
      ))}
    </div>
  );
}
function Status({ state }: { state: Sync }) {
  return (
    <span className={"pe-state " + syncStates[state][1]}>
      <i />
      {syncStates[state][0]}
    </span>
  );
}
function Latest({ data, section, navigate }: ViewProps) {
  const summary = section === "resumen";
  const rows = data.payments.latest.slice(0, summary ? 5 : 20);
  return (
    <section className="pe-panel pe-table-card">
      <div className="pe-panel-title">
        <h2>Pagos recientes</h2>
        {summary ? (
          <button
            className="pe-more"
            type="button"
            onClick={() => navigate("pagos")}
          >
            Ver pagos <ArrowForwardRounded fontSize="small" />
          </button>
        ) : (
          <span>
            {rows.length} de {quantity(data.payments.count)}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="pe-empty">
          No hay pagos confirmados en este período.
        </div>
      ) : (
        <table
          className="pe-table pe-latest"
          aria-label="Pagos confirmados más recientes"
        >
          <thead>
            <tr>
              <th>Referencia Khipu</th>
              <th>Fecha y hora</th>
              <th>Modalidad</th>
              <th>Monto</th>
              <th>Zoho Books</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.reference + row.paidAt + i}>
                <td data-label="Referencia Khipu">
                  <strong style={{ overflowWrap: "anywhere" }}>
                    {row.reference ?? "No disponible"}
                  </strong>
                </td>
                <td data-label="Fecha y hora">{chileTime(row.paidAt, true)}</td>
                <td data-label="Modalidad">{modes[row.mode]}</td>
                <td data-label="Monto">
                  <strong>{formatCurrency(row.amount)}</strong>
                </td>
                <td data-label="Zoho Books">
                  <Status state={row.sync} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
function Queries({ data }: { data: Overview }) {
  const { queries } = data;
  return (
    <>
      <div className="pe-charts">
        <QueryChart queries={queries} />
        <section className="pe-panel pe-outcomes">
          <div className="pe-panel-title">
            <h2>Resultado de las consultas</h2>
          </div>
          <p>
            {quantity(queries.count)} consultas · {quantity(queries.distinct)}{" "}
            RUT distintos
          </p>
          {outcomeKeys.map((key) => {
            const n = queries.series.reduce((sum, row) => sum + row[key], 0);
            return (
              <div className="pe-track" key={key}>
                <div>
                  {outcomes[key]} <strong>{quantity(n)}</strong>
                </div>
                <div>
                  <i
                    style={{
                      width: queries.count
                        ? (n / queries.count) * 100 + "%"
                        : "0%",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </section>
      </div>
      <section className="pe-panel pe-table-card">
        <div className="pe-panel-title">
          <h2>Detalle diario</h2>
          <span>Hora de Santiago</span>
        </div>
        <div
          className="pe-scroll"
          role="region"
          aria-label="Detalle por día"
          tabIndex={0}
        >
          <table className="pe-table">
            <thead>
              <tr>
                <th>Día</th>
                {outcomeKeys.map((key) => (
                  <th key={key}>{outcomes[key]}</th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {[...queries.series].reverse().map((d) => (
                <tr key={d.date}>
                  <td>{dateLabel(d.date, true)}</td>
                  {outcomeKeys.map((key) => (
                    <td key={key}>{quantity(d[key])}</td>
                  ))}
                  <td>
                    <strong>{quantity(d.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
function Payments({ data }: { data: Overview }) {
  const p = data.payments;
  return (
    <div className="pe-charts">
      <section className="pe-panel pe-table-card">
        <div className="pe-panel-title">
          <h2>Pagos confirmados por fecha de pago</h2>
        </div>
        <table
          className="pe-table pe-small"
          aria-label="Clientes únicos por modalidad"
        >
          <thead>
            <tr>
              <th>Modalidad</th>
              <th>Clientes</th>
              <th>Pagos</th>
              <th>Monto</th>
            </tr>
          </thead>
          <tbody>
            {[...modeKeys, "all" as const].map((key) => {
              const row = key === "all" ? p : p.modes[key];
              return (
                <tr key={key}>
                  <td>{key === "all" ? "Total" : modes[key]}</td>
                  <td data-label="Clientes">{quantity(row.customers)}</td>
                  <td data-label="Pagos">{quantity(row.count)}</td>
                  <td data-label="Monto">{formatCurrency(row.amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="pe-copy">
          Si un cliente pagó en ambas modalidades, aparece en cada una y se
          cuenta una sola vez en el total.
        </p>
      </section>
      <ModeChart payments={p} />
    </div>
  );
}
function Books({ data }: { data: Overview }) {
  const { sync } = data.payments;
  return (
    <section className="pe-panel pe-table-card">
      <div className="pe-panel-title">
        <h2>Estado de los pagos confirmados</h2>
      </div>
      <table
        className="pe-table pe-small"
        aria-label="Estado de sincronización registrado en el portal"
      >
        <thead>
          <tr>
            <th>Estado local</th>
            <th>Pagos</th>
            <th>Monto</th>
          </tr>
        </thead>
        <tbody>
          {(Object.keys(syncStates) as Sync[]).map((key) => (
            <tr key={key}>
              <td>
                <Status state={key} />
              </td>
              <td data-label="Pagos">{quantity(sync[key].count)}</td>
              <td data-label="Monto">{formatCurrency(sync[key].amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pe-copy">
        Último estado guardado en el portal. Esta vista no consulta Zoho Books
        ni reenvía pagos.
      </p>
    </section>
  );
}

export function DashboardViews(props: ViewProps) {
  const { section, data } = props;
  if (section === "analisis") return <PaymentAnalysis data={data} />;
  if (section === "consultas") return <Queries data={data} />;
  if (section === "zoho") return <Books data={data} />;
  return (
    <>
      {section === "resumen" ? (
        <>
          <Stats data={data} />
          <div className="pe-charts">
            <QueryChart queries={data.queries} />
            <ModeChart payments={data.payments} />
          </div>
        </>
      ) : (
        <Payments data={data} />
      )}
      {(section === "resumen" || data.role === "VIEWER") && (
        <Latest {...props} />
      )}
    </>
  );
}
