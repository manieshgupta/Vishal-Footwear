import { LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuthSession, useLogoutMutation } from '../../hooks/useAuth';

/**
 * Authenticated Owner Admin Portal shell protected by ProtectedRoute + server requireAdmin.
 */
export function AdminPortalShell() {
  const navigate = useNavigate();
  const { data: session } = useAuthSession();
  const logoutMutation = useLogoutMutation();

  const handleLogout = async () => {
    await logoutMutation.mutateAsync();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <Link
            to="/admin/inventory"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SoleCraft Admin
          </Link>

          <nav className="flex items-center gap-5 sm:gap-6 text-sm font-medium overflow-x-auto">
            <NavLink
              to="/admin/inventory"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Inventory
            </NavLink>
            <NavLink
              to="/admin/employees"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Employees
            </NavLink>
            <NavLink
              to="/admin/attendance"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Attendance
            </NavLink>
            <NavLink
              to="/admin/billing"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Billing
            </NavLink>
            <NavLink
              to="/admin/commissions"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Commissions
            </NavLink>
            <NavLink
              to="/admin/payroll"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 pb-0.5 border-b-2 transition-colors ${
                  isActive
                    ? 'text-slate-900 border-slate-900 font-semibold'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`
              }
            >
              Payroll
            </NavLink>
            <Link
              to="/"
              className="text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Catalog
            </Link>
          </nav>

          <div className="flex items-center gap-4 shrink-0">
            {session?.user && (
              <span className="hidden sm:inline text-sm text-slate-600 whitespace-nowrap">
                {session.user.fullName}
              </span>
            )}
            <button
              type="button"
              onClick={handleLogout}
              disabled={logoutMutation.isPending}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{logoutMutation.isPending ? 'Signing out...' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
