import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthSession } from '../../hooks/useAuth';

interface ProtectedRouteProps {
  children?: ReactNode;
}

/**
 * Route guard for `/admin/*` views.
 * Checks `/api/v1/auth/me` using React Query and redirects unauthenticated
 * visitors to `/admin/login`. Real authorization is always enforced server-side
 * by `requireAdmin` middleware.
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const location = useLocation();
  const { data, isLoading, isError, refetch } = useAuthSession();

  if (isLoading) {
    return (
      <div
        className="min-h-screen bg-slate-50 flex items-center justify-center p-6"
        aria-busy="true"
        aria-live="polite"
      >
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-8">
          <div className="h-4 w-32 bg-slate-200 rounded animate-pulse mb-4" />
          <div className="h-3 w-48 bg-slate-100 rounded animate-pulse mb-6" />
          <div className="space-y-3">
            <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <h1 className="text-lg font-semibold text-slate-900">
            Unable to verify owner session
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            The authentication service did not respond. Confirm the backend API is running and retry.
          </p>
          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              Retry Connection
            </button>
            <Link
              to="/admin/login"
              state={{ from: location }}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!data?.authenticated || !data.user) {
    return <Navigate to="/admin/login" replace state={{ from: location }} />;
  }

  return children ? <>{children}</> : <Outlet />;
}
