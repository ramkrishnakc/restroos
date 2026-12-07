import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../services/api';
import { useAppDispatch } from '../store';
import {
  fetchUnreadNotificationsThunk,
  fetchWorkspaceContext,
  loginSuccessAction,
} from '../store/actions';
import { CarouselSlide } from '../types';
import { Carousal } from '../components/ui/Carousal';

const slideArray: CarouselSlide[] = [
  {
    id: 'sl_1',
    title: 'Run Your Restaurant Effortlessly',
    subtitle: 'Manage orders, tables, and staff from one sleek dashboard.',
    imageUrl: '/src/assets/images/slide1.jpg',
    active: true,
    tag: 'All-in-One POS',
  },
  {
    id: 'sl_2',
    title: 'Turn Tables Faster',
    subtitle: 'Track reservations, floor plans, and waitlists in real time.',
    imageUrl: '/src/assets/images/slide2.jpg',
    active: true,
    tag: 'Smart Dining',
  },
  {
    id: 'sl_3',
    title: 'Zero Missed Orders',
    subtitle: 'Send tickets straight from the table to the kitchen instantly.',
    imageUrl: '/src/assets/images/slide3.jpg',
    active: true,
    tag: 'Kitchen Display',
  },
  {
    id: 'sl_4',
    title: 'Cut Food Waste',
    subtitle: 'Track ingredients automatically and get low-stock alerts before you run out.',
    imageUrl: '/src/assets/images/slide4.jpg',
    active: true,
    tag: 'Smart Stock',
  },
  {
    id: 'sl_5',
    title: 'Know Your Numbers',
    subtitle: 'Monitor daily sales, peak hours, and top-selling dishes anywhere.',
    imageUrl: '/src/assets/images/slide5.jpg',
    active: true,
    tag: 'Live Insights',
  },
  {
    id: 'sl_6',
    title: 'Split Bills in Seconds',
    subtitle: 'Accept cards, QR codes, and cash with zero friction at the counter.',
    imageUrl: '/src/assets/images/slide6.jpg',
    active: true,
    tag: 'Quick Billing',
  },
  {
    id: 'sl_7',
    title: 'Simplify Shift Scheduling',
    subtitle: 'Track clock-ins, tips, and team performance with a few taps.',
    imageUrl: '/src/assets/images/slide7.jpg',
    active: true,
    tag: 'Team Hub',
  },
];

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [workspaceName, setWorkspaceName] = useState('RestroOS Platform');
  const [name, setName] = useState('Platform Super Admin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [errorTone, setErrorTone] = useState<'error' | 'warn'>('error');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 2FA state
  const [requires2fa, setRequires2fa] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');

  // Forgot password state
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  useEffect(() => {
    apiClient
      .get('/auth/status')
      .then(res => {
        setInitialized(Boolean(res.data.initialized));
        if (res.data.workspaceName) setWorkspaceName(res.data.workspaceName);
      })
      .catch(() => {
        setError('Unable to reach RestroOS API.');
      })
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setErrorTone('error');
    setMessage('');
    setSubmitting(true);
    try {
      if (requires2fa) {
        const res = await apiClient.post('/auth/verify-2fa', { email, code: twoFactorCode });
        dispatch(loginSuccessAction(res.data.token, res.data.user));
        await dispatch(fetchWorkspaceContext() as never);
        await dispatch(fetchUnreadNotificationsThunk() as never);
        return navigate('/', { replace: true });
      }

      const endpoint = initialized ? '/auth/login' : '/auth/claim-owner';
      const payload = initialized ? { email, password } : { name, email, password, workspaceName };
      const res = await apiClient.post(endpoint, payload);

      if (res.data?.requires2fa) {
        setRequires2fa(true);
        setMessage('A 6-digit verification code has been sent to your email.');
        setSubmitting(false);
        return;
      }

      dispatch(loginSuccessAction(res.data.token, res.data.user));
      await dispatch(fetchWorkspaceContext() as never);
      await dispatch(fetchUnreadNotificationsThunk() as never);
      return navigate('/', { replace: true });
    } catch (err: unknown) {
      const resp = (err as { response?: { status?: number; data?: { message?: string } } })?.response;
      const msg = resp?.data?.message;
      setErrorTone(resp?.status === 503 || resp?.status === 429 ? 'warn' : 'error');
      setError(msg || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setForgotSubmitting(true);
    try {
      const res = await apiClient.post('/auth/forgot-password', { email: forgotEmail });
      setMessage(res.data?.message || 'Password reset link sent to your email.');
      setShowForgot(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to send password reset email.');
    } finally {
      setForgotSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="relative hidden lg:flex flex-col justify-between p-12 bg-slate-900 overflow-hidden">
        <Carousal
          slides={slideArray}
          className="absolute inset-0 w-full h-full object-cover opacity-95"
        />

        <div className="relative z-10">
          <div className="font-display text-2xl font-bold tracking-tight text-amber-400">
            RestroOS
          </div>
          <p className="mt-1 text-sm text-slate-300">Hospitality & Multi-Venue Operations Suite</p>
        </div>

        <div className="relative z-10 max-w-md space-y-4">
          <h1 className="font-display text-xl font-semibold text-white leading-tight text-balance">
            Unified control for restaurants, cafes, bakeries, craft bars, and cloud kitchens.
          </h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            Multi-tenant branch orchestration, live POS & kitchen display tickets, inventory
            procurement, payroll, reconciliation, and offline sync backed by NestJS and MongoDB.
          </p>
          <div className="pt-2 flex items-center gap-3 text-xs text-slate-300">
            <span>Multi-Branch</span>
            <span aria-hidden="true">·</span>
            <span>Role Dashboards</span>
            <span aria-hidden="true">·</span>
            <span>Email 2FA</span>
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
                : requires2fa
                  ? 'Two-Factor Authentication'
                  : showForgot
                    ? 'Reset Your Password'
                    : initialized
                      ? 'Sign in to your workspace'
                      : 'Initialize Platform Super Admin'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              {requires2fa
                ? 'Enter the 6-digit code sent to your email inbox.'
                : showForgot
                  ? 'Enter your account email to receive a secure password reset link.'
                  : initialized
                    ? 'Enter your hospitality staff, tenant admin, or platform credentials to sign in.'
                    : 'First-time setup: claim the Platform Super Admin account and set its password.'}
            </p>
          </div>

          {error && (
            <div
              className={`px-4 py-3 text-sm rounded-lg border ${
                errorTone === 'warn'
                  ? 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800'
                  : 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900'
              }`}
            >
              {error}
            </div>
          )}
          {message && (
            <div className="px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg">
              {message}
            </div>
          )}

          {!checking && showForgot ? (
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="forgotEmail"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Account Work Email
                </label>
                <input
                  id="forgotEmail"
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={e => setForgotEmail(e.target.value)}
                  placeholder="name@restaurant.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>
              <button
                type="submit"
                disabled={forgotSubmitting}
                className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
              >
                {forgotSubmitting ? 'Sending Reset Link...' : 'Send Password Reset Link'}
              </button>
              <button
                type="button"
                onClick={() => setShowForgot(false)}
                className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              >
                Back to Sign In
              </button>
            </form>
          ) : !checking && requires2fa ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="twoFactorCode"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  6-Digit Verification Code
                </label>
                <input
                  id="twoFactorCode"
                  type="text"
                  required
                  maxLength={6}
                  value={twoFactorCode}
                  onChange={e => setTwoFactorCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-base font-mono tracking-widest text-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Verify & Sign In'}
              </button>
            </form>
          ) : !checking ? (
            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
              {!initialized && (
                <>
                  <div>
                    <label
                      htmlFor="workspaceName"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Hospitality Group / Brand Name
                    </label>
                    <input
                      id="workspaceName"
                      type="text"
                      required
                      value={workspaceName}
                      onChange={e => setWorkspaceName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="name"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Owner Full Name
                    </label>
                    <input
                      id="name"
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="workEmail"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Work Email
                </label>
                <input
                  id="workEmail"
                  type="email"
                  required
                  autoComplete="off"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="name@restaurant.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {initialized ? 'Password' : 'Create Super Admin Password (min 6 chars)'}
                  </label>
                  {initialized && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgot(true);
                        setForgotEmail(email);
                      }}
                      className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg transition-colors disabled:opacity-60"
              >
                {submitting ? 'Authenticating...' : initialized ? 'Sign In' : 'Claim Super Admin & Launch RestroOS'}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
