import { CheckCircle2, MailCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { updateUserAction } from '../store/actions';
import { selectIsAuthenticated } from '../store/selectors';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);

  const emailParam = searchParams.get('email') ?? '';
  const tokenParam = searchParams.get('token') ?? '';

  const [email, setEmail] = useState(emailParam);
  const [token, setToken] = useState(tokenParam);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const verifyWithParams = async (targetEmail: string, targetToken: string) => {
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/verify-email', {
        email: targetEmail,
        token: targetToken,
      });
      setVerified(true);
      setMessage(res.data?.message || 'Your email address has been verified successfully.');
      if (isAuthenticated) {
        dispatch(updateUserAction({ isEmailVerified: true }));
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to verify email. The verification token may be invalid or expired.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (emailParam && tokenParam) {
      void verifyWithParams(emailParam, tokenParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailParam, tokenParam]);

  const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    await verifyWithParams(email, token);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
            {verified ? <CheckCircle2 className="w-5 h-5" /> : <MailCheck className="w-5 h-5" />}
          </div>
          <div>
            <div className="font-display text-sm font-bold text-amber-500 mb-1">RestroOS</div>
            <h1 className="font-display text-2xl font-semibold">Verify Email Address</h1>
            <p className="text-xs text-slate-500 mt-1">
              Confirm your account email address to activate security notifications and Email 2FA.
            </p>
          </div>
        </div>

        {message && (
          <div className="px-4 py-3 text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg">
            {message}
          </div>
        )}
        {error && (
          <div className="px-4 py-3 text-xs text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 rounded-lg">
            {error}
          </div>
        )}

        {verified ? (
          <button
            type="button"
            onClick={() => navigate(isAuthenticated ? '/profile' : '/login', { replace: true })}
            className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg"
          >
            {isAuthenticated ? 'Return to Profile Settings' : 'Continue to Sign In'}
          </button>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="verifyEmail" className="block text-xs font-medium mb-1.5">
                Email Address
              </label>
              <input
                id="verifyEmail"
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="verifyToken" className="block text-xs font-medium mb-1.5">
                Verification Token
              </label>
              <input
                id="verifyToken"
                type="text"
                required
                value={token}
                onChange={e => setToken(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full btn-accent py-2.5 px-4 text-sm font-medium rounded-lg disabled:opacity-60"
            >
              {submitting ? 'Verifying Email...' : 'Verify Email'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
