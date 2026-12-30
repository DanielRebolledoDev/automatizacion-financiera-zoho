import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  DashboardOutlined,
  InsightsRounded,
  QueryStatsRounded,
  ReceiptLongOutlined,
  SyncRounded,
  PeopleOutlineRounded,
  DescriptionOutlined,
  MenuRounded,
  ArrowBackRounded,
  CloseRounded,
  LogoutRounded,
  RefreshRounded,
  ChevronRightRounded,
  DateRangeOutlined,
} from "@mui/icons-material";
import { Alert, CircularProgress, Drawer, IconButton } from "@mui/material";
import brand from "../../assets/logo-cls-white.png";
import { PortalGlobe } from "./PortalGlobe";
import { roles, type Session } from "./adminAuth";
import {
  fetchOverview,
  periods,
  chileTime,
  dateLabel,
  type Overview,
  type Period,
} from "./dashboardData";
import { DashboardViews } from "./DashboardViews";
import "./dashboard.css";
import { Records } from "./Records";

const sections = {
  resumen: {
    label: "Resumen",
    title: "Resumen general",
    icon: DashboardOutlined,
  },
  analisis: {
    label: "Análisis",
    title: "Análisis de pagos",
    icon: InsightsRounded,
  },
  consultas: {
    label: "Consultas",
    title: "Consultas de deuda",
    icon: QueryStatsRounded,
  },
  pagos: {
    label: "Pagos",
    title: "Pagos",
    icon: ReceiptLongOutlined,
  },
  clientes: {
    label: "Clientes",
    title: "Clientes",
    icon: PeopleOutlineRounded,
  },
  facturas: { label: "Facturas", title: "Facturas", icon: DescriptionOutlined },
  zoho: {
    label: "Zoho Books",
    title: "Sincronización con Zoho Books",
    icon: SyncRounded,
  },
};
export type Section = keyof typeof sections;
type Props = {
  session: Session;
  onLogout: () => void;
  loggingOut: boolean;
  logoutError: string;
  updateSession: (next: Pick<Session, "role" | "expiresAt"> | null) => void;
};

export function AdminDashboard({
  session,
  onLogout,
  loggingOut,
  logoutError,
  updateSession,
}: Props) {
  const [params, setParams] = useSearchParams();
  const key = params.get("vista") ?? "resumen";
  const operational = session.role !== "VIEWER";
  const allowed = (view: string) =>
    operational || (view !== "clientes" && view !== "facturas");
  const section =
    Object.hasOwn(sections, key) && allowed(key) ? (key as Section) : "resumen";
  const catalog = section === "clientes" || section === "facturas";
  const current = sections[section];
  const days =
    periods.find((value) => String(value) === params.get("dias")) ?? 7;
  const [drawer, setDrawer] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<{
    period: Period;
    revision: number;
    data: Overview | null;
  }>();
  const busy = result?.period !== days || result.revision !== refresh;
  const data = !busy ? result.data : null;

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(15000),
    ]);
    void fetchOverview(days, signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        updateSession(next);
        if (next) setResult({ period: days, revision: refresh, data: next });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ period: days, revision: refresh, data: null });
      });
    return () => controller.abort();
  }, [days, refresh, updateSession]);

  function navigate(view: Section, period = days) {
    setDrawer(false);
    setParams({ vista: view, dias: String(period) });
    window.scrollTo({ top: 0 });
  }

  const menu = (mobile: boolean) => (
    <div className="pe-side">
      <div className="pe-logo">
        <img src={brand} alt="Cunlogan" />
        {mobile && (
          <IconButton
            aria-label="Cerrar menú"
            sx={{ color: "white" }}
            onClick={() => setDrawer(false)}
          >
            <CloseRounded />
          </IconButton>
        )}
      </div>
      <nav aria-label="Administración">
        <div className="pe-category">Pago Express</div>
        {(Object.keys(sections) as Section[]).filter(allowed).map((view) => {
          const { icon: Icon, label } = sections[view];
          return (
            <button
              key={view}
              type="button"
              aria-current={section === view ? "page" : undefined}
              onClick={() => navigate(view)}
            >
              <Icon />
              {label}
            </button>
          );
        })}
      </nav>
      <div className="pe-illustration" aria-hidden="true">
        <PortalGlobe />
      </div>
      <div className="pe-exit">
        <Link to="/pago-express">
          <ArrowBackRounded />
          Ir a Pago Express
        </Link>
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => {
            setDrawer(false);
            onLogout();
          }}
        >
          <LogoutRounded />
          {loggingOut ? "Cerrando…" : "Cerrar sesión"}
        </button>
      </div>
    </div>
  );
  return (
    <div className="pe-admin">
      <aside className="pe-desktop">{menu(false)}</aside>
      <Drawer open={drawer} onClose={() => setDrawer(false)}>
        {menu(true)}
      </Drawer>
      <div className="pe-body">
        <header className="pe-topbar">
          <div className="pe-location">
            <IconButton
              onClick={() => setDrawer(true)}
              aria-label="Abrir menú"
              sx={{ display: { xs: "inline-flex", md: "none" }, ml: -1 }}
            >
              <MenuRounded />
            </IconButton>
            <span>Administración</span>
            <ChevronRightRounded fontSize="small" />
            <strong>{current.label}</strong>
          </div>
          <div className="pe-user">
            <span className="pe-local">Entorno local</span>
            <span className="pe-avatar" aria-hidden="true">
              {session.email.split("@")[0].slice(0, 2).toUpperCase()}
            </span>
            <div className="pe-name">
              <b>{session.email}</b>
              <span>{roles[session.role]}</span>
            </div>
          </div>
        </header>
        <main className="pe-content">
          {logoutError && <Alert severity="error">{logoutError}</Alert>}
          <div className="pe-heading">
            <div>
              <h1>{current.title}</h1>
              <p className="pe-period">
                {catalog
                  ? "Registros locales · Todas las fechas"
                  : data && (
                      <>
                        <DateRangeOutlined fontSize="inherit" />{" "}
                        {dateLabel(data.from)} – {dateLabel(data.to, true)}{" "}
                        <span>·</span> {chileTime(data.asOf)} h, Santiago
                      </>
                    )}
              </p>
            </div>
            <div className="pe-options">
              {!catalog && (
                <div role="group" aria-label="Período" className="pe-segments">
                  {periods.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={value === days}
                      onClick={() => navigate(section, value)}
                    >
                      {value} días
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                className="pe-reload"
                disabled={busy || loggingOut}
                onClick={() => setRefresh((n) => n + 1)}
                aria-label="Actualizar datos"
                title="Actualizar datos"
              >
                <RefreshRounded />
              </button>
            </div>
          </div>
          {busy ? (
            <div className="pe-panel pe-loading" role="status">
              <CircularProgress size={26} />
              Cargando actividad…
            </div>
          ) : data ? (
            <>
              {!loggingOut &&
                ((section === "consultas" && session.role === "ADMIN") ||
                  (operational &&
                    (section === "pagos" ||
                      section === "zoho" ||
                      section === "clientes" ||
                      section === "facturas"))) && (
                  <Records
                    key={[section, days, refresh, session.role].join(":")}
                    section={section}
                    days={days}
                    updateSession={updateSession}
                  />
                )}
              {!catalog && (
                <DashboardViews
                  data={data}
                  section={section}
                  navigate={navigate}
                />
              )}
            </>
          ) : (
            <Alert
              severity="error"
              action={
                <button
                  className="pe-more"
                  type="button"
                  onClick={() => setRefresh((n) => n + 1)}
                >
                  Reintentar
                </button>
              }
            >
              No pudimos cargar los datos del panel.
            </Alert>
          )}
          <p className="pe-note">
            Datos locales de Pago Express. Incluyen pruebas y simulaciones.
          </p>
        </main>
      </div>
    </div>
  );
}
