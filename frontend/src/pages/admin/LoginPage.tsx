import { type FormEvent, useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Lock } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuthSession, useLoginMutation } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/api/client';

const loginFormSchema = z.object({
  username: z.string().trim().min(3, 'Enter your owner username (at least 3 characters).'),
  password: z.string().min(1, 'Enter your password.'),
});

interface RedirectState {
  from?: {
    pathname?: string;
  };
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as RedirectState | null)?.from?.pathname || '/admin';

  const { data: session, isLoading: sessionLoading } = useAuthSession();
  const loginMutation = useLoginMutation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionLoading && session?.authenticated && session.user) {
      navigate(redirectTo, { replace: true });
    }
  }, [session, sessionLoading, navigate, redirectTo]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldError(null);

    const parsed = loginFormSchema.safeParse({ username, password });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message || 'Please check your credentials.');
      return;
    }

    try {
      await loginMutation.mutateAsync({
        username: parsed.data.username,
        password: parsed.data.password,
      });
      navigate(redirectTo, { replace: true });
    } catch {
      // Error state is surfaced via loginMutation.error
    }
  };

  const serverErrorMessage =
    loginMutation.error instanceof ApiClientError
      ? loginMutation.error.message
      : loginMutation.error instanceof Error
        ? loginMutation.error.message
        : null;

  const activeError = fieldError || serverErrorMessage;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            SoleCraft Retail
          </Link>

          <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
            <Link
              to="/"
              className="inline-flex items-center gap-2 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Customer Catalog</span>
            </Link>
          </nav>

          <div className="shrink-0">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
              Owner Access Only
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center">
        <div className="w-full max-w-6xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <section className="lg:col-span-6 space-y-6">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Shop Operations Portal
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
              Manage footwear inventory, billing, commissions, and payroll in one place.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Sign in with your owner credentials to open your secure session. Staff members do not have login access; customer visitors browse live stock on the public catalog.
            </p>

            <dl className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <dt className="text-sm font-semibold text-slate-900">
                  Stock &amp; Dynamic Sizing
                </dt>
                <dd className="mt-1 text-sm text-slate-600">
                  Manage IND, UK, EU, and custom size runs with instant catalog sync.
                </dd>
              </div>
              <div>
                <dt className="text-sm font-semibold text-slate-900">
                  Sales, Returns &amp; Payroll
                </dt>
                <dd className="mt-1 text-sm text-slate-600">
                  Lock commission snapshots per invoice and compute prorated monthly payroll.
                </dd>
              </div>
            </dl>
          </section>

          <section className="lg:col-span-6 lg:pl-8">
            <div className="w-full max-w-md mx-auto bg-white border border-slate-200 rounded-xl p-8">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-semibold text-slate-900">
                    Owner Sign In
                  </h2>
                  <p className="text-xs text-slate-500">
                    Protected HTTP-only cookie session
                  </p>
                </div>
              </div>

              {activeError && (
                <div
                  role="alert"
                  className="mt-6 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{activeError}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
                <div>
                  <label
                    htmlFor="owner-username"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Username
                  </label>
                  <input
                    id="owner-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter owner username"
                    className="mt-1.5 w-full min-h-[44px] px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>

                <div>
                  <label
                    htmlFor="owner-password"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Password
                  </label>
                  <div className="mt-1.5 relative">
                    <input
                      id="owner-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loginMutation.isPending}
                  className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 whitespace-nowrap"
                >
                  {loginMutation.isPending ? 'Signing in...' : 'Sign In to Owner Portal'}
                </button>
              </form>

              <p className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 leading-relaxed">
                Repeated failed attempts trigger a temporary 15-minute account and IP lockout.
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
