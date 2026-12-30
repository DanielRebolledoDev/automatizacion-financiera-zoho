import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  CircularProgress,
} from "@mui/material";
import {
  SearchRounded,
  CloseRounded,
  VisibilityOutlined,
  VisibilityOffOutlined,
  ChevronLeftRounded,
  ChevronRightRounded,
  ContentCopyRounded,
  CheckRounded,
} from "@mui/icons-material";
import { formatCurrency } from "../../shared/utils/formatCurrency";
import {
  chileTime,
  dateLabel,
  modes,
  outcomes,
  quantity,
  syncStates,
  type Period,
} from "./dashboardData";
import {
  customerLabels,
  invoiceLabels,
  paymentLabels,
  fetchRecords,
  type Pay,
  type RecordSection,
  type Update,
  type Row,
  type RecordsPage,
} from "./recordsApi";
import "./records.css";

const scope = {
  pagos: [
    "Registro de pagos",
    "Por fecha de creación",
    "Referencia, cliente o factura",
    paymentLabels,
  ],
  zoho: [
    "Pagos en Zoho Books",
    "Confirmados en el período · Estado local",
    "Referencia, cliente o factura",
    {},
  ],
  clientes: [
    "Directorio de clientes",
    "Por última actualización",
    "Nombre o razón social",
    customerLabels,
  ],
  facturas: [
    "Registro de facturas",
    "Por última actualización",
    "Número de factura o cliente",
    invoiceLabels,
  ],
  consultas: ["Registro de consultas", "Hora de Santiago", "", outcomes],
} as const;
const payHeaders = [
  "Referencia Khipu",
  "Cliente",
  "Creación",
  "Monto",
  "Pago",
  "Zoho Books",
];
const headers = {
  pagos: payHeaders,
  zoho: ["Referencia Khipu", "Cliente", "Confirmación", "Monto", "Zoho Books"],
  clientes: [
    "Cliente",
    "Estado",
    "Facturas",
    "Pagos confirmados",
    "Actualización",
  ],
  facturas: [
    "Factura",
    "Cliente",
    "Vencimiento",
    "Total",
    "Saldo local",
    "Estado",
  ],
  consultas: ["Consulta", "Resultado", "RUT consultado"],
};
type Props = { section: RecordSection; days: Period; updateSession: Update };
const syncLabels = Object.fromEntries(
  Object.entries(syncStates).map(([k, [text]]) => [k, text]),
);
const statusStyle = (s: string) =>
  ["PAID", "ACTIVE", "WITH_DEBT"].includes(s)
    ? "success"
    : ["FAILED", "ERROR", "OVERDUE", "BLOCKED"].includes(s)
      ? "danger"
      : ["PENDING", "PARTIALLY_PAID", "IN_PROGRESS"].includes(s)
        ? "warning"
        : "quiet";
function badge(label: string, variant: string) {
  return (
    <span className={"pe-state " + variant}>
      <i />
      {label}
    </span>
  );
}
const state = (p: Pay) =>
  p.review
    ? badge("En revisión", "warning")
    : badge(paymentLabels[p.status], statusStyle(p.status));
const books = (p: Pay) =>
  p.status !== "PAID" && p.sync === "NOT_SYNCED"
    ? "No aplica"
    : badge(syncStates[p.sync][0], syncStates[p.sync][1]);
function PaymentDetail({ p, close }: { p: Pay; close: () => void }) {
  const [copy, setCopy] = useState("");
  const when = (at: string | null) =>
    at
      ? new Date(at).toLocaleString("es-CL", { timeZone: "America/Santiago" })
      : "—";
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={close}
      aria-labelledby="pe-detail"
    >
      <DialogTitle
        id="pe-detail"
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        Detalle del pago
        <IconButton onClick={close} aria-label="Cerrar detalle">
          <CloseRounded />
        </IconButton>
      </DialogTitle>
      <DialogContent className="pe-record-detail">
        <p>{p.customer}</p>
        <strong>{formatCurrency(p.amount, p.currency)}</strong> ·{" "}
        {p.mode === "MANUAL_SELECTION" ? "Selección manual" : modes[p.mode]}
        <dl>
          <dt>Referencia Khipu</dt>
          <dd>
            {p.reference ?? "No disponible"}{" "}
            {p.reference && (
              <IconButton
                size="small"
                aria-label="Copiar referencia"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(p.reference!);
                    setCopy("Copiada");
                  } catch {
                    setCopy("Copia manualmente");
                  }
                }}
              >
                {copy === "Copiada" ? (
                  <CheckRounded fontSize="small" />
                ) : (
                  <ContentCopyRounded fontSize="small" />
                )}
              </IconButton>
            )}
            <small role="status">{copy}</small>
          </dd>
          <dt>Estado del pago</dt>
          <dd>{state(p)}</dd>
          <dt>Creación</dt>
          <dd>{when(p.createdAt)}</dd>
          <dt>Confirmación</dt>
          <dd>{when(p.paidAt)}</dd>
          <dt>Zoho Books</dt>
          <dd>{books(p)}</dd>
          <dt>ID de pago en Books</dt>
          <dd>{p.booksId ?? "—"}</dd>
          <dt>Sincronización</dt>
          <dd>{when(p.syncedAt)}</dd>
        </dl>
        <h3>Documentos asociados ({p.documentCount})</h3>
        {p.documents.map((d, i) => (
          <div key={i}>
            <b>{d.number}</b>
            <span>{formatCurrency(d.amount, p.currency)}</span>
          </div>
        ))}
        {p.documents.length < p.documentCount && (
          <small>Se muestran los primeros 30 documentos.</small>
        )}
        <p className="pe-local-info">
          {p.review || ["REVIEW_REQUIRED", "FAILED", "SENDING"].includes(p.sync)
            ? "Verifica el registro en Books antes de cualquier intervención. No repitas el envío."
            : p.status === "PAID" && p.sync !== "SYNCED"
              ? "El pago figura confirmado en el portal. Verifica la referencia en Zoho Books antes de intervenir."
              : "Estado guardado en el portal. Horas de Santiago."}
        </p>
      </DialogContent>
    </Dialog>
  );
}

function VisibleRut({
  lookup,
  update,
  hide,
}: {
  lookup: string;
  update: Update;
  hide: () => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    const c = new AbortController();
    const dismiss = () => {
      c.abort();
      hide();
    };
    const timer = window.setTimeout(dismiss, 30000);
    document.addEventListener("visibilitychange", dismiss);
    window.addEventListener("blur", dismiss);
    window.addEventListener("pagehide", dismiss);
    const request = window.setTimeout(() => {
      if (c.signal.aborted) return;
      void fetchRecords("rut", { lookup }, update, c.signal)
        .then((data) => {
          if (!c.signal.aborted)
            setValue(data.rut.replace(/\B(?=(\d{3})+-)/g, "."));
        })
        .catch(() => {
          if (!c.signal.aborted) setValue("No disponible");
        });
    }, 0);
    return () => {
      c.abort();
      window.clearTimeout(request);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", dismiss);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("pagehide", dismiss);
    };
  }, [lookup, update, hide]);
  return (
    <button
      className="pe-more"
      type="button"
      onClick={hide}
      title="Ocultar RUT"
    >
      {value ?? "Consultando…"} <VisibilityOffOutlined fontSize="small" />
    </button>
  );
}

function Grid({
  section,
  rows,
  updateSession,
}: {
  section: RecordSection;
  rows: Row[];
  updateSession: Update;
}) {
  const [open, setOpen] = useState<Pay | null>(null);
  const [lookup, setLookup] = useState("");
  const titles = headers[section];
  function columns(r: Row) {
    if ("reference" in r)
      return [
        <button
          type="button"
          className="pe-more pe-ref"
          onClick={() => setOpen(r)}
        >
          {r.reference ?? "No disponible"}
          <ChevronRightRounded fontSize="small" />
        </button>,
        r.customer,
        chileTime(
          section === "zoho" && r.paidAt ? r.paidAt : r.createdAt,
          true,
        ),
        <b>{formatCurrency(r.amount, r.currency)}</b>,
        ...(section === "zoho" ? [] : [state(r)]),
        books(r),
      ];
    if ("outcome" in r)
      return [
        r.at ? chileTime(r.at, true) : dateLabel(r.day, true),
        badge(outcomes[r.outcome], statusStyle(r.outcome)),
        !r.lookup ? (
          "No registrado"
        ) : lookup === r.lookup ? (
          <VisibleRut
            key={lookup}
            lookup={lookup}
            update={updateSession}
            hide={hide}
          />
        ) : (
          <button
            className="pe-more"
            type="button"
            onClick={() => setLookup(r.lookup ?? "")}
          >
            <VisibilityOutlined fontSize="small" />
            Ver RUT
          </button>
        ),
      ];
    if ("businessName" in r)
      return [
        <b>{r.businessName}</b>,
        badge(customerLabels[r.status], statusStyle(r.status)),
        r._count.documents,
        r._count.payments,
        chileTime(r.updatedAt, true),
      ];
    return [
      <b>{r.documentNumber}</b>,
      r.customer,
      dateLabel(r.dueDate, true),
      formatCurrency(r.totalAmount, r.currency),
      <b>{formatCurrency(r.outstandingAmount, r.currency)}</b>,
      badge(invoiceLabels[r.status], statusStyle(r.status)),
    ];
  }
  const hide = useCallback(() => setLookup(""), []);
  return (
    <>
      <table className="pe-table pe-small" aria-label={scope[section][0]}>
        <thead>
          <tr>
            {titles.map((t) => (
              <th key={t} scope="col">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns(r).map((cell, j) => (
                <td key={titles[j]} data-label={titles[j]}>
                  <div>{cell}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {open && <PaymentDetail p={open} close={() => setOpen(null)} />}
    </>
  );
}

const initial = { page: 1, term: "", status: "", sync: "" };
export function Records({ section, days, updateSession }: Props) {
  const [filters, setFilters] = useState(initial);
  const { term, page, status, sync } = filters;
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<{
    request: typeof initial;
    data: RecordsPage | null;
  }>();
  const [title, note, placeholder, statuses] = scope[section];
  const payment = section === "pagos" || section === "zoho";
  const data = result?.request === filters ? result.data : undefined;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  useEffect(() => {
    const c = new AbortController();
    const body = {
      page,
      ...(section !== "clientes" && section !== "facturas" ? { days } : {}),
      ...(section !== "consultas" ? { term } : {}),
      ...(section !== "zoho" ? { status } : {}),
      ...(payment ? { sync } : {}),
    };
    void fetchRecords(section, body, updateSession, c.signal)
      .then((next) => {
        if (!c.signal.aborted) setResult({ request: filters, data: next });
      })
      .catch(() => {
        if (!c.signal.aborted) setResult({ request: filters, data: null });
      });
    return () => c.abort();
  }, [
    filters,
    section,
    days,
    page,
    term,
    sync,
    status,
    payment,
    updateSession,
  ]);
  const filter = (values: Partial<typeof initial>) =>
    setFilters({ ...filters, term: draft.trim(), page: 1, ...values });
  return (
    <section className="pe-panel pe-table-card pe-records">
      <div className="pe-panel-title">
        <h2>{title}</h2>
        <span>{note}</span>
      </div>
      <form
        className="pe-filters"
        onSubmit={(e) => {
          e.preventDefault();
          filter({});
        }}
      >
        {placeholder && (
          <label>
            <SearchRounded fontSize="small" />
            <input
              autoComplete="off"
              aria-label="Buscar registros"
              placeholder={placeholder}
              title={
                payment
                  ? "Referencia Khipu, ID de Zoho, cliente o factura"
                  : placeholder
              }
              value={draft}
              maxLength={100}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
        )}
        {section !== "zoho" && (
          <select
            aria-label="Estado"
            value={status}
            onChange={(e) => filter({ status: e.target.value })}
          >
            <option value="">
              {section === "consultas"
                ? "Todos los resultados"
                : "Todos los estados"}
            </option>
            {Object.entries(statuses).map(([k, n]) => (
              <option value={k} key={k}>
                {n}
              </option>
            ))}
          </select>
        )}
        {payment && (
          <select
            aria-label="Sincronización"
            value={sync}
            onChange={(e) => filter({ sync: e.target.value })}
          >
            <option value="">Zoho Books · Todos</option>
            {Object.entries(syncLabels).map(([k, n]) => (
              <option value={k} key={k}>
                {n}
              </option>
            ))}
          </select>
        )}
        {placeholder && (
          <button type="submit" className="pe-search">
            Buscar
          </button>
        )}
        {(term || status || sync || draft) && (
          <button
            type="button"
            className="pe-more"
            onClick={() => {
              setDraft("");
              setFilters({ ...initial });
            }}
          >
            Limpiar
          </button>
        )}
        {section === "consultas" && (
          <small>
            Ver un RUT registra el acceso. Se oculta a los 30 segundos.
          </small>
        )}
      </form>
      {data === undefined ? (
        <div className="pe-empty" role="status">
          <CircularProgress size={18} /> Cargando registros…
        </div>
      ) : data === null ? (
        <div className="pe-empty" role="alert">
          No se pudieron cargar los registros.{" "}
          <button
            className="pe-more"
            onClick={() => setFilters({ ...filters })}
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          {data.rows.length ? (
            <Grid
              section={section}
              rows={data.rows}
              updateSession={updateSession}
            />
          ) : (
            <div role="status" className="pe-empty">
              Sin registros para esta selección.
            </div>
          )}
          <div className="pe-paging">
            <span role="status">
              {quantity(data.total)}{" "}
              {data.total === 1 ? "registro" : "registros"}
            </span>
            <IconButton
              aria-label="Página anterior"
              size="small"
              onClick={() => setFilters({ ...filters, page: page - 1 })}
              disabled={page <= 1}
            >
              <ChevronLeftRounded />
            </IconButton>
            {page} / {pages}
            <IconButton
              aria-label="Página siguiente"
              size="small"
              onClick={() => setFilters({ ...filters, page: page + 1 })}
              disabled={page >= pages}
            >
              <ChevronRightRounded />
            </IconButton>
          </div>
        </>
      )}
    </section>
  );
}
