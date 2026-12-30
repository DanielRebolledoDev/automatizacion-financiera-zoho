import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowBack,
  EastRounded,
  LockOutlined,
  AlternateEmailRounded,
  PhonelinkLockOutlined,
  RefreshRounded,
} from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Container,
  InputAdornment,
  TextField,
  Stack,
  Typography,
} from "@mui/material";
import { Link, useSearchParams } from "react-router-dom";
import brand from "../../assets/logo-cls-white.png";
import { getSession, start, end, type Session } from "./adminAuth";

import { PortalBrand } from "../../shared/components/PortalBrand";
import { PortalGlobe } from "./PortalGlobe";
import { AdminDashboard } from "./AdminDashboard";

function errorMessage(code: string | null) {
  switch (code) {
    case "attempt":
      return "El intento venció o ya fue utilizado. Vuelve a iniciar sesión.";
    case "authorization":
      return "No se completó la autorización en Zoho.";
    case "mismatch":
      return "La cuenta abierta en Zoho no coincide con el correo que ingresaste. Usa tu correo principal y selecciona esa misma cuenta en Zoho.";
    case "identity":
    case "access":
      return "Esta cuenta no tiene acceso al panel. Consulta al administrador.";
    case "provider":
      return "No pudimos verificar tu identidad con Zoho. Inténtalo nuevamente.";
    case "unavailable":
      return "No pudimos completar el acceso. Inténtalo en unos minutos.";
    default:
      return "";
  }
}

function Identity() {
  return (
    <Box
      sx={{
        position: "relative",
        overflow: "hidden",
        background: "linear-gradient(143deg,#102C47 0%,#134971 95%)",
        color: "white",
        px: { xs: 3, sm: 5 },
        py: { xs: 2.8, sm: 5 },
        minHeight: { md: 438 },
        display: "flex",
        flexDirection: { xs: "row", md: "column" },
        gap: { xs: 2, md: 7 },
        alignItems: { xs: "center", md: "flex-start" },
        justifyContent: { xs: "space-between", md: "flex-start" },
      }}
    >
      <Box
        component="img"
        src={brand}
        alt="Cunlogan"
        sx={{
          width: { xs: 130, md: 176 },
          maxWidth: "53%",
          height: "auto",
          position: "relative",
          zIndex: 1,
        }}
      />
      <Typography
        component="p"
        sx={{
          fontWeight: 700,
          fontSize: { xs: 13, sm: 18, md: 33 },
          position: "relative",
          zIndex: 1,
          letterSpacing: "-.035em",
        }}
      >
        Pago Express
      </Typography>
      <PortalGlobe />
    </Box>
  );
}

export function AdminAccessPage() {
  const [params, setParams] = useSearchParams();
  const [session, setSession] = useState<Session | null | undefined>();
  const [error, setError] = useState(() => errorMessage(params.get("error")));
  const [info, setInfo] = useState("");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(false);
  const [iteration, setIteration] = useState(0);
  const sessionEvents = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const channel =
      typeof BroadcastChannel === "function"
        ? new BroadcastChannel("pe-admin-local")
        : null;
    sessionEvents.current = channel;
    if (channel)
      channel.onmessage = ({ data }) => {
        if (data === "logout") {
          setSession(null);
          setError("");
          setInfo("Cerraste la sesión del panel en otra pestaña.");
        }
      };
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setSession(undefined);
      setIteration((n) => n + 1);
    };
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pageshow", restore);
      sessionEvents.current = null;
      channel?.close();
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]);
    void getSession(signal)
      .then((value) => {
        if (abort.signal.aborted) return;
        setSession(value);
        setRetry(false);
        if (value) setError("");
      })
      .catch(() => {
        if (abort.signal.aborted) return;
        setSession(null);
        setRetry(true);
        setError("No pudimos conectar con el panel de administración.");
      });
    return () => abort.abort();
  }, [iteration]);
  useEffect(() => {
    if (!session) return;
    const timeout = window.setTimeout(
      () => {
        setSession(null);
        setError("");
        setInfo("Tu sesión venció. Ingresa de nuevo para continuar.");
      },
      Math.max(0, Date.parse(session.expiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [session]);

  const updateSession = useCallback(
    (next: Pick<Session, "expiresAt" | "role"> | null) => {
      if (!next) {
        setSession(null);
        setInfo(
          "Tu sesión ya no está disponible. Ingresa de nuevo para continuar.",
        );
        setError("");
        return;
      }
      setSession((current) =>
        current
          ? { ...current, role: next.role, expiresAt: next.expiresAt }
          : current,
      );
    },
    [],
  );
  const handleClick = async () => {
    if (busy) return;
    setError("");
    setInfo("");
    if (!session) setParams({}, { replace: true });
    if (retry) {
      setSession(undefined);
      setIteration((n) => n + 1);
      return;
    }
    const address = email.trim();
    if (
      !session &&
      !/^(?!\.)(?!.*\.\.)[A-Za-z0-9._+-]{1,64}(?<!\.)@cunlogan\.com$/i.test(
        address,
      )
    ) {
      setEmailError("Ingresa tu correo principal @cunlogan.com.");
      return;
    }
    setBusy(true);
    try {
      if (!session) {
        await start(address.toLowerCase());
        return;
      }
      await end();
      setEmail("");
      setEmailError("");
      setSession(null);
      setParams({}, { replace: true });
      setInfo("Cerraste la sesión del panel.");
      sessionEvents.current?.postMessage("logout");
    } catch {
      setError(
        session
          ? "No pudimos cerrar la sesión. Inténtalo otra vez."
          : "No se pudo iniciar el acceso. Inténtalo otra vez.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (session) {
    return (
      <AdminDashboard
        session={session}
        updateSession={updateSession}
        onLogout={handleClick}
        loggingOut={busy}
        logoutError={error}
      />
    );
  }
  return (
    <Box
      component="main"
      sx={{
        background:
          "linear-gradient(135deg,#F4F7FA 0%,#E8EEF5 45%,#F7FAFC 100%)",
        py: { xs: 3, md: 7 },
        display: "flex",
      }}
    >
      <Container
        maxWidth="lg"
        sx={{
          display: "flex",
          flexDirection: "column",
          minHeight: { xs: "calc(88svh - 48px)", md: "calc(88svh - 112px)" },
        }}
      >
        <PortalBrand />
        <Box sx={{ maxWidth: 928, width: "100%", mx: "auto", my: "auto" }}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0,1fr)", md: "0.9fr 1.1fr" },
              borderRadius: "24px",
              overflow: "hidden",
              bgcolor: "white",
              boxShadow: "0 20px 60px rgba(16,38,63,.1)",
            }}
          >
            <Identity />
            <Stack
              component="form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (session === null) void handleClick();
              }}
              spacing={2.4}
              sx={{
                p: { xs: 3, sm: 5, md: 5.5 },
                minWidth: 0,
                justifyContent: "center",
              }}
            >
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center", color: "secondary.dark" }}
              >
                <LockOutlined fontSize="small" />
                <Typography
                  sx={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    letterSpacing: 1.3,
                    textTransform: "uppercase",
                  }}
                >
                  Acceso interno
                </Typography>
              </Stack>
              <Box>
                <Typography
                  variant="h5"
                  component="h1"
                  color="primary.dark"
                  sx={{
                    letterSpacing: "-.03em",
                    fontSize: { xs: 25, md: 30 },
                    lineHeight: 1.25,
                  }}
                >
                  Administración
                </Typography>
                {session === undefined ? (
                  <Typography
                    role="status"
                    color="text.secondary"
                    sx={{ mt: 2 }}
                  >
                    Comprobando tu sesión…
                  </Typography>
                ) : (
                  <Typography
                    color="text.secondary"
                    sx={{ mt: 1.5, fontSize: 15, lineHeight: 1.65 }}
                  >
                    Ingresa tu correo corporativo para continuar con tu cuenta
                    de Zoho.
                  </Typography>
                )}
              </Box>
              {session === null && !retry && (
                <TextField
                  label="Correo corporativo"
                  id="panel-correo"
                  name="email"
                  type="email"
                  autoComplete="username"
                  fullWidth
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailError("");
                    setError("");
                    setInfo("");
                  }}
                  disabled={busy}
                  error={!!emailError}
                  helperText={emailError || undefined}
                  placeholder="nombre@cunlogan.com"
                  slotProps={{
                    htmlInput: {
                      autoCapitalize: "none",
                      autoCorrect: "off",
                      spellCheck: false,
                      maxLength: 77,
                      inputMode: "email",
                    },
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <AlternateEmailRounded
                            sx={{ fontSize: 20, color: "#597793" }}
                          />
                        </InputAdornment>
                      ),
                    },
                  }}
                  sx={{
                    "& .MuiOutlinedInput-root": { borderRadius: "13px" },
                    "& .MuiInputBase-input": { fontSize: { xs: 16, md: 15 } },
                  }}
                />
              )}
              {error && <Alert severity="error">{error}</Alert>}
              {info && <Alert severity="info">{info}</Alert>}
              {session !== undefined && (
                <Button
                  variant="contained"
                  color="primary"
                  size="large"
                  type="submit"
                  disabled={busy}
                  endIcon={
                    busy ? (
                      <CircularProgress size={18} color="inherit" />
                    ) : retry ? (
                      <RefreshRounded />
                    ) : (
                      <EastRounded />
                    )
                  }
                  sx={{ minHeight: 52, fontSize: 15 }}
                >
                  {retry
                    ? "Volver a intentar"
                    : busy
                      ? "Conectando con Zoho…"
                      : "Continuar con Zoho"}
                </Button>
              )}
              {session === null && !retry && (
                <Stack
                  direction="row"
                  spacing={1.2}
                  sx={{ alignItems: "center" }}
                >
                  <PhonelinkLockOutlined
                    sx={{ fontSize: 22, color: "secondary.dark" }}
                  />
                  <Typography
                    color="text.secondary"
                    sx={{ fontSize: 12.5, lineHeight: 1.55 }}
                  >
                    Si Zoho te pide verificación, aprueba el acceso en{" "}
                    <strong>OneAuth</strong> desde tu celular.
                  </Typography>
                </Stack>
              )}
            </Stack>
          </Box>
          <Button
            component={Link}
            to="/pago-express"
            startIcon={<ArrowBack />}
            sx={{ mt: 1.6 }}
          >
            Volver a Pago Express
          </Button>
        </Box>
      </Container>
    </Box>
  );
}
