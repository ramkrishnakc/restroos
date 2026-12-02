import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../services/api';
import { useAppDispatch } from '../store';
import { fetchUnreadNotificationsThunk, fetchWorkspaceContext, loginSuccessAction } from '../store/actions';

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [workspaceName, setWorkspaceName] = useState('Saffron & Hearth Hospitality');
  const [name, setName] = useState('Elena Vance');
  const [email, setEmail] = useState('owner@saffronhearth.com');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiClient
      .get('/auth/status')
      .then((res) => {
        setInitialized(Boolean(res.data.initialized));
        if (res.data.defaultEmail) setEmail(res.data.defaultEmail);
        if (res.data.workspaceName) setWorkspaceName(res.data.workspaceName);
      })
      .catch(() => {
        setError('Unable to reach RestroOS API.');
      })
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = initialized ? '/auth/login' : '/auth/claim-owner';
      const payload = initialized
        ? { email, password }
        : { name, email, password, workspaceName };
      const res = await apiClient.post(endpoint, payload);
      dispatch(loginSuccessAction(res.data.token, res.data.user));
      await dispatch(fetchWorkspaceContext() as never);
      await dispatch(fetchUnreadNotificationsThunk() as never);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="relative hidden lg:flex flex-col justify-between p-12 bg-slate-900 overflow-hidden">
        <img
          src="/src/assets/images/restro_woodfired_bistro_1796012070925.jpg"
          alt="Wood-fired bistro dining table"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-slate-950/60" />

        <div className="relative z-10">
          <div className="font-display text-2xl font-bold tracking-tight text-white">RestroOS</div>
          <p className="mt-1 text-sm text-slate-300">Hospitality & Multi-Venue Operations Suite</p>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <h1 className="font-display text-3xl font-semibold text-white leading-tight text-balance">
            Unified control for restaurants, cafes, bakeries, craft bars, and cloud kitchens.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Multi-tenant branch orchestration, live POS & kitchen display tickets, inventory procurement, payroll, reconciliation, and offline sync backed by NestJS and MongoDB.
          </p>
          <div className="pt-2 flex items-center gap-3 text-xs text-slate-300">
            <span>Multi-Branch</span>
            <span aria-hidden="true">·</span>
            <span>Role Dashboards</span>
            <span aria-hidden="true">·</span>
            <span>Offline Queue</span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <div className="lg:hidden font-display text-xl font-bold text-slate-900 dark:text-slate-100 mb-6">
              RestroOS
            </div>
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {checking
                ? 'Connecting to RestroOS...'
                : initialized
                  ? 'Sign in to your workspace'
                  : 'Initialize workspace owner account'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {initialized
                ? 'Enter your hospitality staff or owner credentials to access operations.'
                : 'First-time setup: claim the primary owner account and set your password.'}
            </p>
          </div>

          {error && (
            <div className="px-4 py-3 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg">
              {error}
            </div>
          )}

          {!checking && (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!initialized && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Hospitality Group / Brand Name
                    </label>
                    <input
                      type="text"
                      required
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Owner Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Work Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@saffronhearth.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  {initialized ? 'Password' : 'Create Owner Password (min 6 chars)'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
              >
                {submitting
                  ? 'Authenticating...'
                  : initialized
                    ? 'Sign In'
                    : 'Claim Owner Account & Launch RestroOS'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
