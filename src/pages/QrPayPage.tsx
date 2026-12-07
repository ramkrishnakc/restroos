import {
  resolveCurrencySymbol,
  type PaymentQrSessionDTO,
} from '@restro/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Landmark,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { isFeatureHidden } from '../config/hiddenFeatures';
import { apiClient } from '../services/api';

type ScanPayMethod = 'QR Payment' | 'Mobile Banking' | 'Bank Transfer';

export function QrPayPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [session, setSession] = useState<PaymentQrSessionDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [method, setMethod] = useState<ScanPayMethod>('QR Payment');
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadSession = async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.get(`/public/qr-pay/${token}`);
      setSession(res.data as PaymentQrSessionDTO);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'This payment QR session is invalid or no longer available.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, [token]);

  const handleConfirmPay = async () => {
    if (!token || !session) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      // Strictly send only method & note — amount & destination account are locked server-side.
      const res = await apiClient.post(`/public/qr-pay/${token}/confirm`, {
        paymentMethod: method,
        customerNote: customerNote.trim() || undefined,
      });
      setSession(res.data as PaymentQrSessionDTO);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Could not confirm payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const symRaw = resolveCurrencySymbol(session?.currency || 'NPR', session?.currencySymbol);
  const sym = symRaw.length > 1 && !symRaw.endsWith(' ') ? `${symRaw} ` : symRaw;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-accent">
              Verified Scan-to-Pay Checkout
            </div>
            <h1 className="text-lg font-bold mt-0.5">
              {session?.merchantName || 'RestroOS Merchant Checkout'}
            </h1>
          </div>
          <ShieldCheck className="w-7 h-7 text-emerald-600 shrink-0" />
        </div>

        <div className="p-6 space-y-5">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading locked payment details...</div>
          ) : !session ? (
            <div className="py-8 text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <div className="text-sm font-semibold">QR Session Not Found</div>
              <p className="text-xs text-slate-500">{errorMsg}</p>
            </div>
          ) : session.status === 'Paid' ? (
            <div className="py-6 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <div>
                <h2 className="text-base font-bold">Payment Completed</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Order <span className="font-mono font-semibold">{session.orderNumber}</span>
                  {session.splitLabel ? ` (${session.splitLabel})` : ''} has been settled.
                </p>
              </div>
              <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs space-y-1.5 text-left">
                <div className="flex justify-between">
                  <span className="text-slate-500">Paid Amount</span>
                  <span className="font-mono font-bold">
                    {sym}
                    {session.fixedAmount.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Credited Account</span>
                  <span className="font-mono">{session.accountNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Method</span>
                  <span>{session.paidMethod || 'QR Payment'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Reference</span>
                  <span className="font-mono font-semibold">{session.paidReference}</span>
                </div>
              </div>
              <Link
                to={isFeatureHidden('/pos') ? '/orders' : '/pos'}
                className="inline-block px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {isFeatureHidden('/pos') ? 'Return to Orders' : 'Return to Terminal'}
              </Link>
            </div>
          ) : session.status === 'Expired' || session.status === 'Cancelled' ? (
            <div className="py-8 text-center space-y-3">
              <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
              <div className="text-sm font-semibold">QR Payment {session.status}</div>
              <p className="text-xs text-slate-500">
                Please ask your server or cashier to generate a fresh payment QR code for {session.orderNumber}.
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Order: <strong className="font-mono text-slate-900 dark:text-slate-100">{session.orderNumber}</strong>
                  {session.splitLabel ? ` · ${session.splitLabel}` : ''}
                </span>
                {session.irdInvoiceNumber && (
                  <span className="font-mono">{session.irdInvoiceNumber}</span>
                )}
              </div>

              {/* Strictly Fixed & Non-Editable Account and Amount */}
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <div>
                  <label className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
                    <span>Merchant Account Number (Auto-Loaded &amp; Locked)</span>
                    <Lock className="w-3 h-3 text-emerald-600" />
                  </label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={session.accountNumber}
                    aria-label="Locked merchant account number"
                    className="w-full px-3 py-2 text-sm font-mono font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 cursor-not-allowed"
                  />
                  <div className="text-[11px] text-slate-500 mt-1">
                    {session.bankName} · {session.accountTitle}
                  </div>
                </div>

                <div>
                  <label className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
                    <span>Fixed Payable Amount (Cannot Be Altered)</span>
                    <Lock className="w-3 h-3 text-emerald-600" />
                  </label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={`${sym}${session.fixedAmount.toFixed(2)}`}
                    aria-label="Locked payable amount"
                    className="w-full px-3 py-2.5 text-lg font-mono font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Payment Channel Choice */}
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Choose Payment App / Rail
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'QR Payment', icon: QrCode, label: 'QR Wallet' },
                      { id: 'Mobile Banking', icon: Smartphone, label: 'Mobile Bank' },
                      { id: 'Bank Transfer', icon: Landmark, label: 'Bank Transfer' },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = method === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setMethod(item.id)}
                        className={`flex flex-col items-center gap-1 px-2 py-2.5 text-xs font-medium rounded-xl border ${
                          active
                            ? 'border-accent bg-accent-soft text-slate-900 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {method === 'QR Payment' && (
                  <div className="px-3 py-2 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between">
                    <span className="text-slate-500">QR Merchant Code</span>
                    <span className="font-mono font-semibold">
                      {session.qrMerchantCode} · {session.accountNumber}
                    </span>
                  </div>
                )}
                {method === 'Mobile Banking' && (
                  <div className="px-3 py-2 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between">
                    <span className="text-slate-500">{session.mobileBankingProvider}</span>
                    <span className="font-mono font-semibold">{session.mobileBankingNumber}</span>
                  </div>
                )}
                {method === 'Bank Transfer' && (
                  <div className="px-3 py-2 text-[11px] bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-2">
                    <span className="text-slate-500 truncate">
                      {session.bankName} ({session.accountTitle})
                    </span>
                    <span className="font-mono font-semibold shrink-0">{session.accountNumber}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Payer Note (Optional)
                </label>
                <input
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Optional remark or name"
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>

              {errorMsg && (
                <div className="p-2.5 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmPay}
                className="w-full btn-accent py-3 px-4 text-sm font-semibold rounded-xl disabled:opacity-50"
              >
                {submitting
                  ? 'Confirming Payment...'
                  : `Pay ${sym}${session.fixedAmount.toFixed(2)} Now`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
