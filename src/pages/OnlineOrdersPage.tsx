import type { PaginationMeta } from '@restro/shared';
import { Globe, Plus, Printer } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { IrdBillModal } from '../components/billing/IrdBillModal';
import { DataTable } from '../components/ui/DataTable';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveBranchId, selectActiveTenant, selectBranches } from '../store/selectors';
import { useCurrency } from '../utils/currency';

interface OrderRow {
  _id: string;
  orderNumber: string;
  irdInvoiceNumber?: string;
  channel: string;
  serviceType: string;
  customerName: string;
  totalAmount: number;
  paymentMethod: string;
  kitchenStatus: string;
  items: Array<{ name: string; qty: number }>;
  createdAt: string;
}

export function OnlineOrdersPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const branches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const effectiveBranchId = activeBranchId || branches[0]?._id || '';
  const { format } = useCurrency();

  const [rows, setRows] = useState<OrderRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [modalOpen, setModalOpen] = useState(false);
  const [printOrderId, setPrintOrderId] = useState<string | null>(null);

  const [channel, setChannel] = useState('Online Direct');
  const [customerName, setCustomerName] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [serviceType, setServiceType] = useState('Delivery');

  const loadOrders = () => {
    setLoading(true);
    apiClient
      .get('/operations/orders', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          channel: channelFilter !== 'All' ? channelFilter : undefined,
          sortBy,
          sortOrder,
          branchId: activeBranchId || undefined,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, [page, search, channelFilter, sortBy, sortOrder, activeBranchId, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('desc');
    }
  };

  const submitOnlineOrder = async (e: FormEvent) => {
    e.preventDefault();
    const menuRes = await apiClient.get('/operations/menu', { params: { limit: 2 } });
    const firstItem = menuRes.data.items?.[0];
    if (!firstItem) return;
    await apiClient.post('/operations/orders', {
      branchId: effectiveBranchId,
      channel,
      serviceType,
      customerName: customerName || 'Web Guest',
      deliveryAddress,
      paymentMethod: 'Digital Wallet',
      tipAmount: 5,
      items: [
        {
          menuItemId: firstItem._id,
          name: firstItem.name,
          sku: firstItem.sku,
          qty: 2,
          unitPrice: firstItem.price,
          kitchenStation: firstItem.kitchenStation,
          isTaxExempt: Boolean(firstItem.isTaxExempt),
        },
      ],
    });
    setModalOpen(false);
    setCustomerName('');
    setDeliveryAddress('');
    loadOrders();
  };

  const advanceKitchen = async (order: OrderRow) => {
    const seq = ['Queued', 'Preparing', 'Ready', 'Served'];
    const next = seq[Math.min(seq.length - 1, seq.indexOf(order.kitchenStatus) + 1)] ?? 'Preparing';
    await apiClient.patch(`/operations/orders/${order._id}/kitchen-status`, { kitchenStatus: next });
    loadOrders();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Online Ordering & Omnichannel Feed"
        subtitle="Consolidate direct web storefronts, Table QR, UberEats, DoorDash, and IRD Tax Invoices."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Create Web / Aggregator Order</span>
          </button>
        }
      />

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Search order #, IRD invoice #, guest, or channel..."
        filterOptions={['All', 'Online', 'Online Direct', 'UberEats', 'POS']}
        activeFilter={channelFilter}
        onFilterChange={(v) => { setChannelFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        columns={[
          {
            key: 'orderNumber',
            label: 'Order / IRD #',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{r.orderNumber}</div>
                {r.irdInvoiceNumber && <div className="font-mono text-[11px] text-slate-500">{r.irdInvoiceNumber}</div>}
              </div>
            ),
          },
          { key: 'channel', label: 'Channel', sortable: true, render: (r) => <span className="inline-flex items-center gap-1.5 text-xs"><Globe className="w-3.5 h-3.5 text-slate-400" />{r.channel}</span> },
          { key: 'customerName', label: 'Customer', sortable: true, render: (r) => <div><div>{r.customerName}</div><div className="text-xs text-slate-500">{r.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}</div></div> },
          { key: 'serviceType', label: 'Fulfillment', sortable: true, render: (r) => <span className="text-xs">{r.serviceType}</span> },
          { key: 'kitchenStatus', label: 'Kitchen Stage', sortable: true, render: (r) => <span className="text-xs font-medium">{r.kitchenStatus}</span> },
          { key: 'totalAmount', label: 'Total', sortable: true, align: 'right', render: (r) => <span className="font-mono font-medium">{format(r.totalAmount)}</span> },
          {
            key: 'actions',
            label: 'Action',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPrintOrderId(r._id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-accent"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>IRD Bill</span>
                </button>
                {r.kitchenStatus !== 'Served' ? (
                  <button type="button" onClick={() => advanceKitchen(r)} className="text-xs font-medium text-accent hover:underline">
                    Advance Stage
                  </button>
                ) : (
                  <span className="text-xs text-emerald-600">Served</span>
                )}
              </div>
            ),
          },
        ]}
      />

      <IrdBillModal
        isOpen={Boolean(printOrderId)}
        onClose={() => setPrintOrderId(null)}
        orderId={printOrderId}
        sellerFallback={tenant}
      />

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Receive Online / Aggregator Order">
        <form onSubmit={submitOnlineOrder} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Online Direct">Online Direct</option>
                <option value="UberEats">UberEats</option>
                <option value="DoorDash">DoorDash</option>
                <option value="Table QR">Table QR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Fulfillment</label>
              <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
                <option value="Delivery">Delivery</option>
                <option value="Takeout">Takeout</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Guest Name</label>
            <input type="text" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Alex Rivera" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Delivery Address</label>
            <input type="text" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="550 Market St, San Francisco" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Dispatch Order</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
