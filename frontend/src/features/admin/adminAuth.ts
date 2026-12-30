type Role = "ADMIN" | "OPERATOR" | "VIEWER";
export type Session = { email: string; role: Role; expiresAt: string };
export const roles: Record<Role, string> = {
  ADMIN: "Administrador",
  OPERATOR: "Operador",
  VIEWER: "Consulta",
};
// Esta versión solo se sirve con Vite local, en el origen autorizado por el backend.
export const adminRoot = "http://localhost:3000/api/admin";
const root = adminRoot + "/auth";
const request = (
  path: string,
  method: "GET" | "POST",
  signal?: AbortSignal,
  body?: { email: string },
) =>
  fetch(root + path, {
    method,
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal,
    ...(method === "POST"
      ? {
          body: JSON.stringify(body ?? {}),
          headers: { "Content-Type": "application/json" },
        }
      : {}),
  });
export async function getSession(signal: AbortSignal): Promise<Session | null> {
  const response = await request("/session", "GET", signal);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error();
  const value = (await response.json()) as Session;
  if (
    !value ||
    typeof value.email !== "string" ||
    !Object.hasOwn(roles, value.role) ||
    !Number.isFinite(Date.parse(value.expiresAt))
  )
    throw new Error();
  return value;
}
export async function start(email: string) {
  const response = await request(
    "/zoho/start",
    "POST",
    AbortSignal.timeout(10000),
    { email },
  );
  if (!response.ok) throw new Error();
  const value = (await response.json()) as { url: string };
  const target = new URL(value.url);
  if (
    target.origin !== "https://accounts.zoho.com" ||
    target.pathname !== "/oauth/v2/auth" ||
    target.username ||
    target.password
  )
    throw new Error();
  window.location.assign(target.toString());
}
export async function end() {
  const response = await request("/logout", "POST", AbortSignal.timeout(10000));
  if (response.status !== 204) throw new Error();
}
