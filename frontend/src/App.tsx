import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AdminPortalShell } from './pages/admin/AdminPortalShell';
import { AttendancePage } from './pages/admin/AttendancePage';
import { BillingPage } from './pages/admin/BillingPage';
import { CommissionsPage } from './pages/admin/CommissionsPage';
import { EmployeesPage } from './pages/admin/EmployeesPage';
import { InventoryPage } from './pages/admin/InventoryPage';
import { LoginPage } from './pages/admin/LoginPage';
import { PayrollPage } from './pages/admin/PayrollPage';
import { CatalogPage } from './pages/public/CatalogPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export function FrontendApp() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<CatalogPage />} />
            <Route path="/admin/login" element={<LoginPage />} />

            <Route element={<ProtectedRoute />}>
              <Route path="/admin" element={<AdminPortalShell />}>
                <Route index element={<Navigate to="/admin/inventory" replace />} />
                <Route path="inventory" element={<InventoryPage />} />
                <Route path="employees" element={<EmployeesPage />} />
                <Route path="attendance" element={<AttendancePage />} />
                <Route path="billing" element={<BillingPage />} />
                <Route path="commissions" element={<CommissionsPage />} />
                <Route path="payroll" element={<PayrollPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default FrontendApp;
