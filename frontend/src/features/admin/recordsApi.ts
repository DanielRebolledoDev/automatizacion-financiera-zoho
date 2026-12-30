import { adminRoot, roles, type Session } from "./adminAuth";
import type { Mode, Sync, outcomes } from "./dashboardData";

export const paymentLabels = {
  CREATED: "Creado",
  PENDING: "Pendiente",
  IN_PROGRESS: "Verificando",
  PAID: "Pagado",
  FAILED: "Fallido",
  CANCELLED: "Cancelado",
  EXPIRED: "Expirado",
};
export const customerLabels = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
  BLOCKED: "Bloqueado",
};
export const invoiceLabels = {
  PENDING: "Pendiente",
  OVERDUE: "Vencida",
  PARTIALLY_PAID: "Pago parcial",
  PAID: "Pagada",
  CANCELLED: "Cancelada",
  VOID: "Anulada",
};
export type Pay = {
  reference: string | null;
  customer: string;
  mode: Mode | "MANUAL_SELECTION";
  amount: number;
  currency: string;
  status: keyof typeof paymentLabels;
  createdAt: string;
  paidAt: string | null;
  review: boolean;
  sync: Sync;
  syncedAt: string | null;
  booksId: string | null;
  documentCount: number;
  documents: { number: string; type: string; amount: number }[];
};
type Query = {
  day: string;
  at: string | null;
  outcome: keyof typeof outcomes;
  lookup: string | null;
};
type Customer = {
  businessName: string;
  status: keyof typeof customerLabels;
  updatedAt: string;
  _count: { payments: number; documents: number };
};
type Invoice = {
  customer: string;
  documentNumber: string;
  dueDate: string;
  status: keyof typeof invoiceLabels;
  currency: string;
  totalAmount: number;
  outstandingAmount: number;
};
type RowMap = {
  pagos: Pay;
  zoho: Pay;
  consultas: Query;
  clientes: Customer;
  facturas: Invoice;
};
export type RecordSection = keyof RowMap;
export type Row = RowMap[RecordSection];
export type RecordsPage = { rows: Row[]; total: number; limit: number };
type Meta = Pick<Session, "expiresAt" | "role">;
export type Update = (next: Meta | null) => void;
export async function fetchRecords<K extends RecordSection | "rut">(
  section: K,
  body: object,
  update: Update,
  signal: AbortSignal,
) {
  const response = await fetch(adminRoot + "/records/" + section, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  signal.throwIfAborted();
  if (response.status === 401 || response.status === 403) {
    update(null);
    throw new Error();
  }
  if (!response.ok) throw new Error();
  const result = (await response.json()) as Meta & {
    data: K extends "rut" ? { rut: string } : RecordsPage;
  };
  signal.throwIfAborted();
  if (
    !Object.hasOwn(roles, result.role) ||
    !Number.isFinite(Date.parse(result.expiresAt)) ||
    !result.data
  )
    throw new Error();
  update({ role: result.role, expiresAt: result.expiresAt });
  return result.data;
}
