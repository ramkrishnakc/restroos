import type { PaginationMeta } from '@restro/shared';
import { Download, Trash2, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DataTable } from '../components/ui/DataTable';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import { selectActiveTenant } from '../store/selectors';

interface FileRow {
  _id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 'local' | 'cloud';
  folder: string;
  uploadedBy: string;
  publicUrl: string;
  createdAt: string;
}

export function FilesPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const [rows, setRows] = useState<FileRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [folder, setFolder] = useState('Invoices & Menus');
  const [storageProvider, setStorageProvider] = useState<'local' | 'cloud'>('local');
  const [uploading, setUploading] = useState(false);

  const loadFiles = () => {
    setLoading(true);
    apiClient
      .get('/supply/files', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          category: folderFilter !== 'All' ? folderFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadFiles();
  }, [page, search, folderFilter, sortBy, sortOrder, tenant?._id]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('folder', folder);
      formData.append('storageProvider', storageProvider);
      await apiClient.post('/supply/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setSelectedFile(null);
      loadFiles();
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiClient.delete(`/supply/files/${id}`);
    loadFiles();
  };

  const handleDownload = async (row: FileRow) => {
    const res = await apiClient.get(row.publicUrl.replace('/api', ''), { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = row.originalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Files & Document Management"
        subtitle="Upload supplier invoices, printed menu PDFs, health permits, and product photography to local or cloud storage."
      />

      <form
        onSubmit={handleUpload}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-end gap-4"
      >
        <div className="flex-1">
          <label className="block text-xs font-medium mb-1.5">Select File (max 10 MB)</label>
          <input
            type="file"
            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Folder</label>
          <select value={folder} onChange={(e) => setFolder(e.target.value)} className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            <option value="Invoices & Menus">Invoices &amp; Menus</option>
            <option value="Compliance & Permits">Compliance &amp; Permits</option>
            <option value="Product Media">Product Media</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium mb-1.5">Storage Adapter</label>
          <select value={storageProvider} onChange={(e) => setStorageProvider(e.target.value as 'local' | 'cloud')} className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
            <option value="local">Local Filesystem (/uploads)</option>
            <option value="cloud">Cloud Bucket Adapter</option>
          </select>
        </div>
        <button
          type="submit"
          disabled={!selectedFile || uploading}
          className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
        >
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
        </button>
      </form>

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        filterOptions={['All', 'Invoices & Menus', 'Compliance & Permits', 'Product Media']}
        activeFilter={folderFilter}
        onFilterChange={(v) => { setFolderFilter(v); setPage(1); }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        emptyTitle="No uploaded documents yet"
        emptySubtitle="Choose a menu PDF, invoice, or photo above to store it on the server."
        columns={[
          { key: 'originalName', label: 'File Name', sortable: true, render: (r) => <div><div className="font-medium">{r.originalName}</div><div className="text-xs text-slate-500">{r.mimeType}</div></div> },
          { key: 'folder', label: 'Folder', sortable: true, render: (r) => <span className="text-xs">{r.folder}</span> },
          { key: 'storageProvider', label: 'Storage', sortable: true, render: (r) => <span className="font-mono text-xs">{r.storageProvider}</span> },
          { key: 'sizeBytes', label: 'Size', align: 'right', sortable: true, render: (r) => <span className="font-mono text-xs">{Math.max(1, Math.round(r.sizeBytes / 1024))} KB</span> },
          { key: 'uploadedBy', label: 'Uploaded By', sortable: true, render: (r) => <span className="text-xs">{r.uploadedBy}</span> },
          {
            key: 'actions',
            label: 'Actions',
            align: 'right',
            render: (r) => (
              <div className="inline-flex items-center gap-3">
                <button type="button" onClick={() => handleDownload(r)} className="text-xs font-medium text-accent inline-flex items-center gap-1 hover:underline">
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button type="button" onClick={() => handleDelete(r._id)} className="text-xs text-red-600 inline-flex items-center gap-1 hover:underline">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
