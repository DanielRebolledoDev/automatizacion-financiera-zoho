import { adminRoot, roles, type Session } from "./adminAuth";

export const periods = [7, 30, 90] as const;
export type Period = (typeof periods)[number];
export const modes = {
  TOTAL_DEBT: "Deuda total",
  OVERDUE_DEBT: "Solo vencidas",
} as const;
export const syncStates = {
  SYNCED: ["Sincronizado", "success"],
  NOT_SYNCED: ["Sin sincronizar", "quiet"],
  DRY_RUN_READY: ["Simulación lista", "quiet"],
  SENDING: ["Enviando", "info"],
  FAILED: ["Fallido", "danger"],
  REVIEW_REQUIRED: ["Requiere revisión", "warning"],
} as const;
export const outcomes = {
  WITH_DEBT: "Con deuda",
  NO_DEBT: "Sin deuda",
  NOT_FOUND: "No encontrado",
  ERROR: "Error de consulta",
} as const;
export type Mode = keyof typeof modes;
export type Sync = keyof typeof syncStates;
export type QueryDay = Record<keyof typeof outcomes, number> & {
  date: string;
  total: number;
};
export type RecentPayment = {
  reference: string | null;
  paidAt: string;
  mode: Mode;
  amount: number;
  sync: Sync;
};
export type Bucket = { count: number; amount: number };
export type PaymentFlow = {
  created: number;
  confirmed: number;
  open: number;
  cancelled: number;
  expired: number;
  failed: number;
  review: number;
};
export type Analysis = {
  created: Record<Mode | "all", PaymentFlow>;
  firstQueryDay: string | null;
  previous: {
    from: string;
    to: string;
    queries: { count: number; distinct: number } | null;
    payments: Bucket & { customers: number };
  };
};
export type Overview = Pick<Session, "expiresAt" | "role"> & {
  analysis: Analysis;
  asOf: string;
  days: Period;
  from: string;
  to: string;
  queries: { count: number; distinct: number; series: QueryDay[] };
  payments: Bucket & {
    customers: number;
    modes: Record<Mode, Bucket & { customers: number }>;
    sync: Record<Sync, Bucket>;
    latest: RecentPayment[];
  };
};
export async function fetchOverview(
  days: Period,
  signal: AbortSignal,
): Promise<Overview | null> {
  const response = await fetch(adminRoot + "/dashboard?days=" + days, {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error();
  const value = (await response.json()) as Overview;
  if (
    value?.days !== days ||
    !value.analysis?.previous?.payments ||
    !["all", ...Object.keys(modes)].every(
      (key) => value.analysis.created?.[key as Mode | "all"],
    ) ||
    !Object.hasOwn(roles, value.role) ||
    !Number.isFinite(Date.parse(value.expiresAt)) ||
    !Number.isFinite(Date.parse(value.asOf)) ||
    !Array.isArray(value.queries?.series) ||
    value.queries.series.length !== days ||
    !Array.isArray(value.payments?.latest) ||
    !value.payments.latest.every(
      (row) =>
        Object.hasOwn(syncStates, row.sync) &&
        Object.hasOwn(modes, row.mode) &&
        Number.isFinite(Date.parse(row.paidAt)),
    ) ||
    !Object.keys(modes).every((key) => value.payments.modes?.[key as Mode]) ||
    !Object.keys(syncStates).every((key) => value.payments.sync?.[key as Sync])
  )
    throw new Error();
  return value;
}
export const quantity = (n: number) => n.toLocaleString("es-CL");
export function dateLabel(day: string, long = false) {
  return new Date(day + "T12:00:00Z")
    .toLocaleDateString("es-CL", {
      day: "numeric",
      month: "short",
      ...(long ? { year: "numeric" } : {}),
      timeZone: "UTC",
    })
    .replaceAll(" de ", " ")
    .replace(".", "");
}
export const chileTime = (instant: string, date = false) =>
  new Intl.DateTimeFormat("es-CL", {
    ...(date ? ({ day: "2-digit", month: "short" } as const) : {}),
    timeZone: "America/Santiago",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
