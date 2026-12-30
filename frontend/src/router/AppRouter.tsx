import { Navigate, Route, Routes } from "react-router-dom";
import { MockKhipuCheckoutPage } from "../features/mock-khipu/pages/MockKhipuCheckoutPage";
import { PaymentExpressPage } from "../features/payment-express/pages/PaymentExpressPage";
import { PaymentResultPage } from "../features/payment-result/pages/PaymentResultPage";
import { lazy, Suspense } from "react";
import { PortalLayout } from "../shared/layouts/PortalLayout";

const AdminAccessPage = import.meta.env.DEV
  ? lazy(() =>
      import("../features/admin/AdminAccessPage").then((m) => ({
        default: m.AdminAccessPage,
      })),
    )
  : null;

export function AppRouter() {
  return (
    <Routes>
      <Route element={<PortalLayout />}>
        {AdminAccessPage && (
          <Route
            path="/administracion"
            element={
              <Suspense fallback={null}>
                <AdminAccessPage />
              </Suspense>
            }
          />
        )}
        <Route path="/" element={<Navigate to="/pago-express" replace />} />
        <Route path="/pago-express" element={<PaymentExpressPage />} />
        <Route
          path="/pago-express/resultado/:paymentId"
          element={<PaymentResultPage />}
        />
        <Route
          path="/mock-khipu/checkout/:paymentId"
          element={<MockKhipuCheckoutPage />}
        />
        <Route path="*" element={<Navigate to="/pago-express" replace />} />
      </Route>
    </Routes>
  );
}
