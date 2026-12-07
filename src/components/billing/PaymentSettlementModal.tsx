import {
  resolveCurrencySymbol,
  type PaymentQrSessionDTO,
} from '@restro/shared';
import {
  Banknote,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Landmark,
  Lock,
  QrCode,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../../services/api';
import { Modal } from '../ui/Modal';

export interface TenantSettlementInfo {
  name?: string;
  legalName?: string;
  currency?: string;
  currencySymbol?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountTitle?: string;
  qrMerchantCode?: string;
  mobileBankingProvider?: string;
  mobileBankingNumber?: string;
}

interface PaymentSettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string | null;
  orderNumber: string;
  splitId?: string;
  splitLabel?: string;
  balanceDue: number;
  initialMethod?: string;
  initialQrSession?: PaymentQrSessionDTO | null;
  tenant?: TenantSettlementInfo | null;
  isDineIn?: boolean;
  onSettled?: (result?: unknown) => void;
  onOpenBill?: () => void;
}

const SETTLE_METHODS = ['QR Payment', 'Cash', 'Card', 'Bank Transfer', 'Mobile Banking'] as const;

export function PaymentSettlementModal({
  isOpen,
  onClose,
  orderId,
  orderNumber,
  splitId,
  splitLabel,
  balanceDue,
  initialMethod,
  initialQrSession,
  tenant,
  isDineIn,
  onSettled,
  onOpenBill,
}: PaymentSettlementModalProps) {
  const [method, setMethod] = useState<string>(
    initialMethod && initialMethod !== 'Pay Later' && initialMethod !== 'Split Bill'
      ? initialMethod
      : 'QR Payment',
  );
  const [cashTendered, setCashTendered] = useState<string>('');
  const [paymentReference, setPaymentReference] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [releaseTables, setReleaseTables] = useState(Boolean(isDineIn && !splitId));

  const [qrSession, setQrSession] = useState<PaymentQrSessionDTO | null>(initialQrSession ?? null);
  const [loadingQr, setLoadingQr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [paidSuccess, setPaidSuccess] = useState<{ method: string; ref: string; changeDue?: number } | null>(null);

  const symRaw = resolveCurrencySymbol(
    qrSession?.currency || tenant?.currency || 'NPR',
    qrSession?.currencySymbol || tenant?.currencySymbol,
  );
  const sym = symRaw.length > 1 && !symRaw.endsWith(' ') ? `${symRaw} ` : symRaw;

  const accountNumber =
    qrSession?.accountNumber || tenant?.bankAccountNumber || '0019482710042';
  const bankName = qrSession?.bankName || tenant?.bankName || 'Restro Commercial Bank';
  const accountTitle =
    qrSession?.accountTitle || tenant?.bankAccountTitle || tenant?.legalName || tenant?.name || 'RestroOS Venue';
  const mobileProvider =
    qrSession?.mobileBankingProvider || tenant?.mobileBankingProvider || 'Fonepay / Mobile Banking';
  const mobileNumber =
    qrSession?.mobileBankingNumber || tenant?.mobileBankingNumber || accountNumber;
  const qrMerchantCode = qrSession?.qrMerchantCode || tenant?.qrMerchantCode || 'RST-QR-PAY';

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setPaidSuccess(null);
    setCopiedLink(false);
    setPaymentReference('');
    setCustomerNote('');
    setReleaseTables(Boolean(isDineIn && !splitId));
    setCashTendered(balanceDue > 0 ? balanceDue.toFixed(2) : '0.00');
    const resolvedMethod =
      initialMethod && initialMethod !== 'Pay Later' && initialMethod !== 'Split Bill'
        ? initialMethod
        : 'QR Payment';
    setMethod(resolvedMethod);

    if (initialQrSession && (!splitId || initialQrSession.splitId === splitId)) {
      setQrSession(initialQrSession);
    } else {
      setQrSession(null);
    }
  }, [isOpen, orderId, splitId, balanceDue, initialMethod, initialQrSession, isDineIn]);

  const generateQrSession = async () => {
    if (!orderId) return;
    setLoadingQr(true);
    setErrorMsg('');
    try {
      const res = await apiClient.post(`/operations/orders/${orderId}/qr-session`, {
        splitId: splitId || undefined,
      });
      setQrSession(res.data as PaymentQrSessionDTO);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to generate QR payment session.');
    } finally {
      setLoadingQr(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !orderId || method !== 'QR Payment' || paidSuccess) return;
    if (!qrSession || (splitId && qrSession.splitId !== splitId)) {
      generateQrSession();
    }
  }, [isOpen, orderId, method, splitId]);

  // Poll QR session while active so cashier screen updates immediately if customer scans & pays
  useEffect(() => {
    if (!isOpen || !qrSession?.token || qrSession.status !== 'Active' || paidSuccess) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiClient.get(`/public/qr-pay/${qrSession.token}`);
        const latest = res.data as PaymentQrSessionDTO;
        setQrSession(latest);
        if (latest.status === 'Paid') {
          setPaidSuccess({
            method: latest.paidMethod || 'QR Payment',
            ref: latest.paidReference || 'QR-CONFIRMED',
          });
          onSettled?.(latest);
        }
      } catch {
        // ignore transient polling failures
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isOpen, qrSession?.token, qrSession?.status, paidSuccess]);

  const numericCash = Number(cashTendered) || 0;
  const computedChange = Math.max(0, Number((numericCash - balanceDue).toFixed(2)));
  const cashInsufficient = method === 'Cash' && numericCash < balanceDue - 0.01;

  const quickCashAmounts = Array.from(
    new Set([
      Math.ceil(balanceDue),
      Math.ceil(balanceDue / 50) * 50,
      Math.ceil(balanceDue / 100) * 100,
      Math.ceil(balanceDue / 500) * 500,
      Math.ceil(balanceDue / 1000) * 1000,
    ]),
  )
    .filter((amt) => amt >= balanceDue)
    .slice(0, 4);

  const handleSettle = async () => {
    if (!orderId) return;
    if (cashInsufficient) {
      setErrorMsg(`Cash tendered must be at least ${sym}${balanceDue.toFixed(2)}.`);
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await apiClient.post(`/operations/orders/${orderId}/settle`, {
        splitId: splitId || undefined,
        paymentMethod: method,
        cashTendered: method === 'Cash' ? numericCash : undefined,
        paymentReference: paymentReference.trim() || undefined,
        customerNote: customerNote.trim() || undefined,
        releaseTables: releaseTables && !splitId,
      });
      setPaidSuccess({
        method,
        ref: res.data?.payment?.referenceNumber || 'CAPTURED',
        changeDue: res.data?.changeDue ?? 0,
      });
      onSettled?.(res.data);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to capture payment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyScanUrl = async () => {
    const pathOrUri =
      qrSession?.scanUrl ||
      (qrSession?.token ? `/pay-qr/${qrSession.token}` : qrSession?.payloadUri || '');
    if (!pathOrUri) return;
    const absoluteUrl = pathOrUri.startsWith('http')
      ? pathOrUri
      : `${window.location.origin}${pathOrUri.startsWith('/') ? pathOrUri : `/${pathOrUri}`}`;
    try {
      await navigator.clipboard.writeText(absoluteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Settle Payment · ${orderNumber}${splitLabel ? ` (${splitLabel})` : ''}`}
      subtitle="Collect Cash, Card, Bank Transfer, Mobile Banking, or dynamic scan-to-pay QR with server-locked amount and account."
      maxWidthClass="max-w-2xl"
    >
      {paidSuccess ? (
        <div className="py-6 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Payment Captured Successfully
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {splitLabel ? `${splitLabel} · ` : ''}
              {sym}
              {balanceDue.toFixed(2)} settled via <strong>{paidSuccess.method}</strong> · Ref{' '}
              <span className="font-mono">{paidSuccess.ref}</span>
            </p>
            {(paidSuccess.changeDue ?? 0) > 0 && (
              <div className="mt-2 inline-block px-3 py-1.5 text-xs font-mono font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 rounded-lg">
                Change Due to Guest: {sym}
                {paidSuccess.changeDue!.toFixed(2)}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {onOpenBill && (
              <button
                type="button"
                onClick={onOpenBill}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                View / Print Bill
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="btn-accent px-5 py-2 text-xs font-medium rounded-lg"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Amount & Locked Summary Banner */}
          <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500 font-medium">
                {splitLabel ? `Paying Split: ${splitLabel}` : 'Order Balance Due'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {sym}
                {balanceDue.toFixed(2)}
              </div>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-600 dark:text-slate-300">
              <Lock className="w-3.5 h-3.5 text-emerald-600" />
              <span>Amount &amp; Account Server-Locked</span>
            </div>
          </div>

          {/* Method Tabs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {SETTLE_METHODS.map((m) => {
              const active = method === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setMethod(m);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 px-2.5 py-2.5 text-xs font-medium rounded-xl border transition-colors ${
                    active
                      ? 'border-accent bg-accent-soft text-slate-900 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {m === 'QR Payment' && <QrCode className="w-4 h-4" />}
                  {m === 'Cash' && <Banknote className="w-4 h-4" />}
                  {m === 'Card' && <CreditCard className="w-4 h-4" />}
                  {m === 'Bank Transfer' && <Landmark className="w-4 h-4" />}
                  {m === 'Mobile Banking' && <Smartphone className="w-4 h-4" />}
                  <span className="truncate max-w-full">{m}</span>
                </button>
              );
            })}
          </div>

          {/* QR PAYMENT VIEW */}
          {method === 'QR Payment' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900">
              <div className="flex flex-col items-center justify-center gap-2.5 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 bg-slate-50/70 dark:bg-slate-950/60">
                {loadingQr ? (
                  <div className="h-44 flex items-center justify-center text-xs text-slate-500">
                    Generating payment QR...
                  </div>
                ) : qrSession?.qrDataUrl ? (
                  <>
                    <img
                      src={qrSession.qrDataUrl}
                      alt="Scan to pay QR code"
                      className="w-44 h-44 bg-white p-2 rounded-lg border border-slate-200"
                    />
                    <div className="text-[11px] font-mono text-slate-500">
                      Merchant Code: <strong>{qrMerchantCode}</strong>
                    </div>
                  </>
                ) : (
                  <div className="h-44 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                    <span>QR not loaded yet</span>
                    <button
                      type="button"
                      onClick={generateQrSession}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
                    >
                      Generate QR Code
                    </button>
                  </div>
                )}

                {qrSession?.token && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyScanUrl}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-white dark:hover:bg-slate-800"
                    >
                      {copiedLink ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedLink ? 'Copied' : 'Copy QR Link'}</span>
                    </button>
                    <Link
                      to={`/pay-qr/${qrSession.token}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-accent"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open Scan Screen</span>
                    </Link>
                    <button
                      type="button"
                      onClick={generateQrSession}
                      title="Regenerate QR session"
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Locked QR Settlement Details
                </div>
                <p className="text-[11px] text-slate-500">
                  When scanned, the customer&apos;s screen auto-loads and locks both the destination account number and exact payable amount.
                </p>

                <div>
                  <label className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
                    <span>Destination Account Number</span>
                    <Lock className="w-3 h-3 text-slate-400" />
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={accountNumber}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 cursor-not-allowed"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {bankName} · {accountTitle}
                  </div>
                </div>

                <div>
                  <label className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
                    <span>Fixed Payable Amount ({qrSession?.currency || tenant?.currency || 'NPR'})</span>
                    <Lock className="w-3 h-3 text-slate-400" />
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={`${sym}${(qrSession?.fixedAmount ?? balanceDue).toFixed(2)}`}
                    className="w-full px-3 py-2 text-sm font-mono font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Transaction Ref / Trace ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="e.g. QR-TXN-90412"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {/* CASH PAYMENT VIEW */}
          {method === 'Cash' && (
            <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Cash Tendered</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={cashTendered}
                    onChange={(e) => setCashTendered(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Change Due</label>
                  <input
                    type="text"
                    readOnly
                    value={`${sym}${computedChange.toFixed(2)}`}
                    className="w-full px-3 py-2 text-sm font-mono font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-emerald-700 dark:text-emerald-300"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500">Quick Tender:</span>
                <button
                  type="button"
                  onClick={() => setCashTendered(balanceDue.toFixed(2))}
                  className="px-2.5 py-1 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Exact ({sym}
                  {balanceDue.toFixed(2)})
                </button>
                {quickCashAmounts.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCashTendered(amt.toFixed(2))}
                    className="px-2.5 py-1 text-xs font-mono border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {sym}
                    {amt}
                  </button>
                ))}
              </div>
              {cashInsufficient && (
                <div className="text-xs text-red-600 dark:text-red-400">
                  Tendered amount is short by {sym}
                  {(balanceDue - numericCash).toFixed(2)}.
                </div>
              )}
            </div>
          )}

          {/* CARD / BANK TRANSFER / MOBILE BANKING VIEW */}
          {(method === 'Card' || method === 'Bank Transfer' || method === 'Mobile Banking') && (
            <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
              {method === 'Bank Transfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <span>Beneficiary Bank &amp; Title</span>
                      <Lock className="w-3 h-3" />
                    </div>
                    <div className="text-xs font-semibold mt-0.5">
                      {bankName} · {accountTitle}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <span>Locked Account Number</span>
                      <Lock className="w-3 h-3" />
                    </div>
                    <div className="text-xs font-mono font-bold mt-0.5">{accountNumber}</div>
                  </div>
                </div>
              )}

              {method === 'Mobile Banking' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                  <div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <span>Provider</span>
                      <Lock className="w-3 h-3" />
                    </div>
                    <div className="text-xs font-semibold mt-0.5">{mobileProvider}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-1">
                      <span>Locked Mobile / Wallet ID</span>
                      <Lock className="w-3 h-3" />
                    </div>
                    <div className="text-xs font-mono font-bold mt-0.5">{mobileNumber}</div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    {method === 'Card'
                      ? 'Card Approval / Auth Code'
                      : method === 'Bank Transfer'
                        ? 'Bank Transfer / IBAN Ref'
                        : 'Mobile Banking Txn ID'}
                  </label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="Optional trace or receipt number"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Payer Note</label>
                  <input
                    type="text"
                    value={customerNote}
                    onChange={(e) => setCustomerNote(e.target.value)}
                    placeholder="Optional guest note"
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              </div>
            </div>
          )}

          {isDineIn && !splitId && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={releaseTables}
                onChange={(e) => setReleaseTables(e.target.checked)}
              />
              <span>Release occupied dine-in table(s) to Available once fully paid</span>
            </label>
          )}

          {errorMsg && (
            <div className="p-2.5 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
            >
              Close
            </button>
            <button
              type="button"
              disabled={submitting || cashInsufficient || balanceDue <= 0}
              onClick={handleSettle}
              className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {submitting
                ? 'Recording Payment...'
                : method === 'QR Payment'
                  ? 'Confirm QR Payment Received'
                  : `Capture ${sym}${balanceDue.toFixed(2)} via ${method}`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
