import { CheckCircle2, Edit3, MapPin, Phone, Truck, User, UserMinus, XCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal';
import { apiClient } from '../../services/api';
import { useCurrency } from '../../utils/currency';

interface DeliveryDetailResponse {
  job: {
    _id: string;
    trackingCode: string;
    orderNumber: string;
    customerName: string;
    customerPhone?: string;
    pickupAddress?: string;
    deliveryAddress: string;
    provider: string;
    partnerId?: string;
    driverId?: string;
    riderName: string;
    riderPhone?: string;
    etaMinutes: number;
    deliveryFee: number;
    orderTotal: number;
    paymentStatus: string;
    priority: 'Standard' | 'Priority' | 'VIP';
    status: string;
    failureReason?: string;
    proofOfDelivery?: {
      recipientName?: string;
      method?: string;
      note?: string;
      timestamp?: string;
    };
    trackingEvents: Array<{
      stage: string;
      label: string;
      locationNote: string;
      actor: string;
      timestamp: string;
    }>;
  };
  order?: {
    orderNumber: string;
    items: Array<{ name: string; qty: number; unitPrice: number }>;
    totalAmount: number;
    paymentStatus: string;
  } | null;
  driver?: {
    fullName: string;
    phone: string;
    vehicleType: string;
    vehiclePlate: string;
  } | null;
}

const STAGES = [
  'Pending Pickup',
  'Assigned',
  'Picked Up',
  'Out for Delivery',
  'Delivered',
] as const;

export function DeliveryDetailModal({
  deliveryId,
  onClose,
  onUpdated,
  drivers,
  partners,
  canWrite,
}: {
  deliveryId: string | null;
  onClose: () => void;
  onUpdated: () => void;
  drivers: Array<{ _id: string; fullName: string; vehicleType: string; status: string }>;
  partners: Array<{ _id: string; name: string; partnerType: string }>;
  canWrite: boolean;
}) {
  const { format, symbol } = useCurrency();
  const [detail, setDetail] = useState<DeliveryDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);

  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [selectedPartnerId, setSelectedPartnerId] = useState('');
  const [etaMinutes, setEtaMinutes] = useState(20);
  const [locationNote, setLocationNote] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [proofMethod, setProofMethod] = useState('Handed to Guest');
  const [proofNote, setProofNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Inline edit dispatch info
  const [editingInfo, setEditingInfo] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPriority, setEditPriority] = useState<'Standard' | 'Priority' | 'VIP'>('Standard');
  const [editFee, setEditFee] = useState(0);
  const [editEta, setEditEta] = useState(20);

  const loadDetail = () => {
    if (!deliveryId) return;
    setLoading(true);
    setErrorMsg('');
    apiClient
      .get(`/operations/deliveries/${deliveryId}`)
      .then((res: { data: DeliveryDetailResponse }) => {
        const d: DeliveryDetailResponse = res.data;
        setDetail(d);
        setSelectedDriverId(d.job.driverId || '');
        setSelectedPartnerId(d.job.partnerId || '');
        setEtaMinutes(d.job.etaMinutes || 20);
        setRecipientName(d.job.customerName || '');
        setEditPhone(d.job.customerPhone || '');
        setEditAddress(d.job.deliveryAddress || '');
        setEditPriority(d.job.priority || 'Standard');
        setEditFee(Number(d.job.deliveryFee || 0));
        setEditEta(Number(d.job.etaMinutes || 20));
      })
      .catch((err: { response?: { data?: { message?: string } } }) =>
        setErrorMsg(err?.response?.data?.message || 'Failed to load delivery detail.')
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (deliveryId) {
      setEditingInfo(false);
      loadDetail();
    } else {
      setDetail(null);
    }
  }, [deliveryId]);

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!deliveryId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/deliveries/${deliveryId}/assign`, {
        driverId: selectedDriverId || undefined,
        partnerId: selectedPartnerId || undefined,
        etaMinutes,
      });
      loadDetail();
      onUpdated();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to assign driver/partner.');
    }
  };

  const handleUnassign = async () => {
    if (!deliveryId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/deliveries/${deliveryId}/unassign`, {
        note: 'Returned to dispatch pool from detail modal',
      });
      loadDetail();
      onUpdated();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to unassign driver.');
    }
  };

  const handleSaveInfo = async (e: FormEvent) => {
    e.preventDefault();
    if (!deliveryId) return;
    setErrorMsg('');
    try {
      await apiClient.patch(`/operations/deliveries/${deliveryId}`, {
        customerPhone: editPhone,
        deliveryAddress: editAddress,
        priority: editPriority,
        deliveryFee: editFee,
        etaMinutes: editEta,
      });
      setEditingInfo(false);
      loadDetail();
      onUpdated();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to update dispatch details.');
    }
  };

  const advanceStage = async (
    nextStatus: 'Picked Up' | 'Out for Delivery' | 'Delivered' | 'Failed' | 'Cancelled'
  ) => {
    if (!deliveryId) return;
    setErrorMsg('');
    try {
      await apiClient.post(`/operations/deliveries/${deliveryId}/track`, {
        status: nextStatus,
        locationNote: locationNote || detail?.job.deliveryAddress,
        recipientName: nextStatus === 'Delivered' ? recipientName : undefined,
        proofMethod: nextStatus === 'Delivered' ? proofMethod : undefined,
        proofNote: nextStatus === 'Delivered' ? proofNote : undefined,
        failureReason:
          nextStatus === 'Failed' || nextStatus === 'Cancelled'
            ? locationNote || `Marked ${nextStatus}`
            : undefined,
      });
      setLocationNote('');
      loadDetail();
      onUpdated();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setErrorMsg(msg || 'Failed to update tracking status.');
    }
  };

  const job = detail?.job;
  const activeStageIdx = job ? STAGES.indexOf(job.status as (typeof STAGES)[number]) : -1;
  const isTerminal = job ? ['Delivered', 'Cancelled', 'Failed'].includes(job.status) : false;

  return (
    <Modal
      isOpen={Boolean(deliveryId)}
      onClose={onClose}
      title={job ? `Delivery Detail · ${job.trackingCode || job.orderNumber}` : 'Delivery Detail'}
      maxWidthClass="max-w-3xl"
    >
      {loading ? (
        <div className="py-10 text-center text-xs text-slate-400">Loading dispatch details...</div>
      ) : job ? (
        <div className="space-y-5 text-xs">
          {errorMsg && (
            <div className="p-2.5 text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {errorMsg}
            </div>
          )}

          {/* Stage Progress */}
          <div className="grid grid-cols-5 gap-1.5">
            {STAGES.map((st, idx) => {
              const reached = activeStageIdx >= idx;
              return (
                <div
                  key={st}
                  className={`p-2 rounded-lg border text-center ${
                    reached
                      ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium'
                      : 'border-slate-200 dark:border-slate-800 text-slate-400'
                  }`}
                >
                  {st}
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-400" />
                  <span>Customer &amp; Route</span>
                </div>
                {canWrite && !isTerminal && (
                  <button
                    type="button"
                    onClick={() => setEditingInfo((v) => !v)}
                    className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{editingInfo ? 'Close Edit' : 'Edit Route'}</span>
                  </button>
                )}
              </div>
              {editingInfo ? (
                <form onSubmit={handleSaveInfo} className="space-y-2 pt-1">
                  <input
                    type="text"
                    required
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Delivery Address"
                    className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Phone"
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value as typeof editPriority)}
                      className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <option value="Standard">Standard</option>
                      <option value="Priority">Priority</option>
                      <option value="VIP">VIP</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="0.01"
                      value={editFee}
                      onChange={(e) => setEditFee(Number(e.target.value))}
                      placeholder={`Fee (${symbol})`}
                      className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                    <input
                      type="number"
                      min={3}
                      value={editEta}
                      onChange={(e) => setEditEta(Number(e.target.value))}
                      placeholder="ETA min"
                      className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    />
                  </div>
                  <button type="submit" className="btn-accent w-full py-1.5 rounded-lg font-medium">
                    Save Dispatch Edits
                  </button>
                </form>
              ) : (
                <>
                  <div className="text-slate-700 dark:text-slate-300 font-medium">
                    {job.customerName}{' '}
                    {job.customerPhone && (
                      <span className="font-mono text-slate-500 ml-1 inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {job.customerPhone}
                      </span>
                    )}
                  </div>
                  <div className="text-slate-500 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    <div>
                      <div>From: {job.pickupAddress || 'Main Kitchen'}</div>
                      <div className="text-slate-800 dark:text-slate-200 font-medium">
                        To: {job.deliveryAddress}
                      </div>
                    </div>
                  </div>
                  <div className="pt-1 font-mono text-slate-500">
                    Order {job.orderNumber} · Total {format(detail.order?.totalAmount ?? job.orderTotal)} ·
                    Fee {format(job.deliveryFee)} · {job.paymentStatus}
                  </div>
                </>
              )}
            </div>

            <div className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-400" />
                  <span>Assigned Courier &amp; Partner</span>
                </div>
                {canWrite && !isTerminal && job.driverId && (
                  <button
                    type="button"
                    onClick={handleUnassign}
                    className="inline-flex items-center gap-1 text-red-600 hover:underline font-medium"
                  >
                    <UserMinus className="w-3 h-3" />
                    <span>Unassign</span>
                  </button>
                )}
              </div>
              <div className="text-slate-800 dark:text-slate-200 font-medium">
                {job.riderName} · {job.provider}
              </div>
              {detail.driver && (
                <div className="text-slate-500 font-mono">
                  {detail.driver.vehicleType} ({detail.driver.vehiclePlate || 'Standard'}) ·{' '}
                  {detail.driver.phone}
                </div>
              )}
              <div className="font-mono text-slate-500">
                Priority: {job.priority} · ETA: {job.etaMinutes} min · Status: {job.status}
              </div>
              {job.proofOfDelivery?.timestamp && (
                <div className="pt-1 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    POD: {job.proofOfDelivery.recipientName} ({job.proofOfDelivery.method})
                  </span>
                </div>
              )}
              {job.failureReason && (
                <div className="pt-1 text-red-600 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Note: {job.failureReason}</span>
                </div>
              )}
            </div>
          </div>

          {detail.order?.items && detail.order.items.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3">
              <div className="font-semibold mb-1.5">Order Packing Manifest</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {detail.order.items.map((it, idx) => (
                  <div key={idx} className="py-1 flex justify-between font-mono">
                    <span>
                      {it.qty}x {it.name}
                    </span>
                    <span>{format(it.qty * it.unitPrice)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {canWrite && !isTerminal && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <form
                onSubmit={handleAssign}
                className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5"
              >
                <div className="font-semibold">Assign / Reassign Driver &amp; Partner</div>
                <select
                  value={selectedDriverId}
                  onChange={(e) => setSelectedDriverId(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="">Select Driver...</option>
                  {drivers.map((d) => (
                    <option key={d._id} value={d._id}>
                      {d.fullName} ({d.vehicleType} · {d.status})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={selectedPartnerId}
                    onChange={(e) => setSelectedPartnerId(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="">Select Partner...</option>
                    {partners.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={3}
                    max={120}
                    value={etaMinutes}
                    onChange={(e) => setEtaMinutes(Number(e.target.value))}
                    placeholder="ETA min"
                    className="px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="btn-accent w-full py-1.5 text-xs font-medium rounded-lg"
                >
                  Assign &amp; Dispatch
                </button>
              </form>

              <div className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2.5">
                <div className="font-semibold">Live Tracking &amp; Proof of Delivery</div>
                <input
                  type="text"
                  value={locationNote}
                  onChange={(e) => setLocationNote(e.target.value)}
                  placeholder="Checkpoint location / courier note..."
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="POD Recipient"
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                  <select
                    value={proofMethod}
                    onChange={(e) => setProofMethod(e.target.value)}
                    className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  >
                    <option value="Handed to Guest">Handed to Guest</option>
                    <option value="Doorstep Photo">Doorstep Photo</option>
                    <option value="Concierge Desk">Concierge Desk</option>
                    <option value="PIN Verified">PIN Verified</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="POD note (optional)"
                  className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => advanceStage('Picked Up')}
                    className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Picked Up
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceStage('Out for Delivery')}
                    className="px-2.5 py-1 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    En Route
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceStage('Delivered')}
                    className="px-2.5 py-1 bg-emerald-600 text-white rounded-md hover:bg-emerald-700 font-medium"
                  >
                    Complete Delivery
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceStage('Failed')}
                    className="px-2.5 py-1 text-red-600 border border-red-200 dark:border-red-900 rounded-md hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    Mark Failed
                  </button>
                  <button
                    type="button"
                    onClick={() => advanceStage('Cancelled')}
                    className="px-2.5 py-1 text-slate-600 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Tracking Timeline */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="font-semibold">Tracking Checkpoints Timeline</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(job.trackingEvents ?? []).slice().reverse().map((ev, idx) => (
                <div key={idx} className="py-2 flex items-start justify-between gap-4">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {ev.stage}
                    </span>{' '}
                    — <span className="text-slate-700 dark:text-slate-300">{ev.label}</span>
                    <div className="text-[11px] text-slate-500">
                      {ev.locationNote} · Actor: {ev.actor}
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 shrink-0">
                    {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
