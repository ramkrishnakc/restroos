import { Plus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';

interface IntegrationRow {
  _id: string;
  providerKey: string;
  displayName: string;
  category: string;
  webhookUrl: string;
  accountIdentifier: string;
  isEnabled: boolean;
  syncStatus: string;
  lastSyncedAt?: string;
}

export function IntegrationsPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const [items, setItems] = useState<IntegrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('Online Delivery');
  const [webhookUrl, setWebhookUrl] = useState('https://api.example.com/webhooks/restro');
  const [accountIdentifier, setAccountIdentifier] = useState('');

  const loadData = () => {
    setLoading(true);
    apiClient
      .get('/platform/integrations', { params: { limit: 30 } })
      .then((res) => setItems(res.data.items ?? []))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [tenant?._id]);

  const toggle = async (row: IntegrationRow) => {
    await apiClient.patch(`/platform/integrations/${row._id}`, { isEnabled: !row.isEnabled });
    loadData();
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    await apiClient.post('/platform/integrations', {
      displayName,
      category,
      webhookUrl,
      accountIdentifier,
    });
    setModalOpen(false);
    setDisplayName('');
    setAccountIdentifier('');
    loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Third-Party Integrations"
        subtitle="Connect payment gateways, delivery aggregators, accounting ledgers, and guest SMS services."
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg">
            <Plus className="w-4 h-4" />
            <span>Add Integration</span>
          </button>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => (
            <div key={item._id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500">{item.category} · {item.accountIdentifier || item.providerKey}</div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{item.displayName}</h3>
                  <div className="text-xs font-mono text-slate-400 mt-1 break-all">{item.webhookUrl}</div>
                </div>
                <span className={`text-xs font-medium shrink-0 ${item.isEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                  {item.isEnabled ? 'Connected' : 'Paused'}
                </span>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs text-slate-500 font-mono">
                  {item.lastSyncedAt ? `Last sync ${new Date(item.lastSyncedAt).toLocaleTimeString()}` : 'Never synced'}
                </span>
                <button
                  type="button"
                  onClick={() => toggle(item)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                    item.isEnabled
                      ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'btn-accent border-transparent'
                  }`}
                >
                  {item.isEnabled ? 'Pause Connector' : 'Enable Connector'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Add Third-Party Connector">
        <form onSubmit={handleCreate} className="space-y-4">
          <div><label className="block text-xs font-medium mb-1">Provider Name</label><input type="text" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="Toast Kitchen Printer Hub" className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block text-xs font-medium mb-1">Category</label><input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
            <div><label className="block text-xs font-medium mb-1">Account / Store ID</label><input type="text" value={accountIdentifier} onChange={(e) => setAccountIdentifier(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          </div>
          <div><label className="block text-xs font-medium mb-1">Public Webhook URL</label><input type="url" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg">Cancel</button>
            <button type="submit" className="btn-accent px-4 py-2 text-xs font-medium rounded-lg">Connect</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
