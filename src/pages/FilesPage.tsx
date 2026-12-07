import type { PaginationMeta } from '@restro/shared';
import { Download, Lock, Shield, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { DataTable } from '../components/ui/DataTable';
import { FieldLabel, FormErrorAlert } from '../components/ui/FormErrorAlert';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../components/ui/ToastContext';
import { apiClient } from '../services/api';
import { useAppSelector } from '../store';
import {
  selectActiveBranchId,
  selectActiveTenant,
  selectAuthUser,
  selectBranches,
  selectHasAllBranchAccess,
  selectHasPermission,
} from '../store/selectors';

type VisibilityScope = 'ALL_TENANT' | 'ROLE_AND_USER' | 'ADMINS_ONLY';

interface FileRow {
  _id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: 'local' | 'cloud';
  folder: string;
  branchId?: string;
  branchName?: string;
  uploadedBy: string;
  uploadedByUserId?: string;
  visibilityScope?: VisibilityScope;
  allowedRoleKeys?: string[];
  allowedUserIds?: string[];
  allowedPermissions?: string[];
  publicUrl: string;
  createdAt: string;
}

interface AccessOptionsResponse {
  canManageAccess: boolean;
  roles: Array<{ key: string; name: string; isSystem?: boolean }>;
  users: Array<{ _id: string; name: string; email: string; roleKey: string; branchId?: string }>;
  branches: Array<{ _id: string; name: string; code: string; isFlagship?: boolean }>;
  permissions: Array<{ key: string; label: string; module: string }>;
}

const SCOPE_LABELS: Record<VisibilityScope, string> = {
  ALL_TENANT: 'All Tenant Users',
  ROLE_AND_USER: 'Selected Roles / Users / Permissions',
  ADMINS_ONLY: 'Tenant Admins & Owners Only',
};

function getApiError(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { message?: string | string[] } } };
  const msg = maybe?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export function FilesPage() {
  const tenant = useAppSelector(selectActiveTenant);
  const authUser = useAppSelector(selectAuthUser);
  const workspaceBranches = useAppSelector(selectBranches);
  const activeBranchId = useAppSelector(selectActiveBranchId);
  const hasAllBranchAccess = useAppSelector(selectHasAllBranchAccess);
  const canWrite = useAppSelector((s) => selectHasPermission(s, 'files:write'));
  const { showToast } = useToast();

  const [rows, setRows] = useState<FileRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>();
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [formError, setFormError] = useState<string | null>(null);

  // Confirm delete modal state
  const [deletingFile, setDeletingFile] = useState<FileRow | null>(null);

  const [accessOptions, setAccessOptions] = useState<AccessOptionsResponse>({
    canManageAccess: false,
    roles: [],
    users: [],
    branches: [],
    permissions: [],
  });

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [folder, setFolder] = useState('Invoices & Menus');
  const [storageProvider, setStorageProvider] = useState<'local' | 'cloud'>('local');
  const [uploadBranchId, setUploadBranchId] = useState<string>(
    !hasAllBranchAccess && authUser?.branchId ? authUser.branchId : activeBranchId || 'ALL',
  );
  const [uploadVisibility, setUploadVisibility] = useState<VisibilityScope>('ALL_TENANT');
  const [uploadRoles, setUploadRoles] = useState<string[]>([]);
  const [uploadUsers, setUploadUsers] = useState<string[]>([]);
  const [uploadPermissions, setUploadPermissions] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);

  // Edit Access Modal state
  const [editingFile, setEditingFile] = useState<FileRow | null>(null);
  const [editFolder, setEditFolder] = useState('Invoices & Menus');
  const [editBranchId, setEditBranchId] = useState('ALL');
  const [editVisibility, setEditVisibility] = useState<VisibilityScope>('ALL_TENANT');
  const [editRoles, setEditRoles] = useState<string[]>([]);
  const [editUsers, setEditUsers] = useState<string[]>([]);
  const [editPermissions, setEditPermissions] = useState<string[]>([]);
  const [savingAccess, setSavingAccess] = useState(false);

  const branchChoices =
    accessOptions.branches.length > 0
      ? accessOptions.branches
      : workspaceBranches.map((b) => ({ _id: b._id, name: b.name, code: b.code, isFlagship: b.isFlagship }));

  const effectiveBranchFilter = !hasAllBranchAccess && authUser?.branchId ? authUser.branchId : branchFilter;

  const loadAccessOptions = useCallback(() => {
    apiClient
      .get('/supply/files/access-options')
      .then((res) => {
        setAccessOptions({
          canManageAccess: Boolean(res.data?.canManageAccess),
          roles: res.data?.roles ?? [],
          users: res.data?.users ?? [],
          branches: res.data?.branches ?? [],
          permissions: res.data?.permissions ?? [],
        });
      })
      .catch(() => {});
  }, []);

  const loadFiles = useCallback(() => {
    setLoading(true);
    apiClient
      .get('/supply/files', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          category: folderFilter !== 'All' ? folderFilter : undefined,
          branchId: effectiveBranchFilter !== 'ALL' ? effectiveBranchFilter : undefined,
          sortBy,
          sortOrder,
        },
      })
      .then((res) => {
        setRows(res.data.items ?? []);
        setMeta(res.data.meta);
        if (typeof res.data?.canManageAccess === 'boolean') {
          setAccessOptions((prev) => ({ ...prev, canManageAccess: res.data.canManageAccess }));
        }
      })
      .catch((err) => {
        const msg = getApiError(err, 'Failed to load tenant files.');
        setFormError(msg);
        showToast(msg, 'error');
      })
      .finally(() => setLoading(false));
  }, [page, search, folderFilter, effectiveBranchFilter, sortBy, sortOrder, showToast]);

  useEffect(() => {
    loadAccessOptions();
  }, [loadAccessOptions, tenant?._id]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles, tenant?._id]);

  useEffect(() => {
    if (!hasAllBranchAccess && authUser?.branchId) {
      setUploadBranchId(authUser.branchId);
      setBranchFilter(authUser.branchId);
    } else if (activeBranchId) {
      setUploadBranchId(activeBranchId);
    } else {
      setUploadBranchId('ALL');
    }
  }, [hasAllBranchAccess, authUser?.branchId, activeBranchId]);

  const handleSort = (field: string) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !canWrite) {
      setFormError('Please select a file to upload.');
      showToast('Please select a file to upload.', 'warn' as any);
      return;
    }
    setUploading(true);
    setFormError(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('folder', folder);
      formData.append('storageProvider', storageProvider);
      if (uploadBranchId && uploadBranchId !== 'ALL') {
        formData.append('branchId', uploadBranchId);
      }
      if (accessOptions.canManageAccess) {
        formData.append('visibilityScope', uploadVisibility);
        if (uploadVisibility === 'ROLE_AND_USER') {
          formData.append('allowedRoleKeys', JSON.stringify(uploadRoles));
          formData.append('allowedUserIds', JSON.stringify(uploadUsers));
          formData.append('allowedPermissions', JSON.stringify(uploadPermissions));
        }
      }
      await apiClient.post('/supply/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const msg = `Uploaded "${selectedFile.name}" successfully.`;
      showToast(msg, 'success');
      setSelectedFile(null);
      setUploadRoles([]);
      setUploadUsers([]);
      setUploadPermissions([]);
      setUploadVisibility('ALL_TENANT');
      loadFiles();
    } catch (err) {
      const msg = getApiError(err, 'Failed to upload file.');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deletingFile) return;
    try {
      await apiClient.delete(`/supply/files/${deletingFile._id}`);
      const msg = `Deleted "${deletingFile.originalName}".`;
      showToast(msg, 'success');
      setDeletingFile(null);
      loadFiles();
    } catch (err) {
      const msg = getApiError(err, 'Unable to delete file.');
      showToast(msg, 'error');
    }
  };

  const handleDownload = async (row: FileRow) => {
    try {
      const res = await apiClient.get(row.publicUrl.replace('/api', ''), { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = row.originalName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const msg = getApiError(err, 'You do not have permission to download this file.');
      showToast(msg, 'error');
    }
  };

  const openEditAccess = (row: FileRow) => {
    setEditingFile(row);
    setEditFolder(row.folder || 'Invoices & Menus');
    setEditBranchId(row.branchId || 'ALL');
    setEditVisibility(row.visibilityScope || 'ALL_TENANT');
    setEditRoles(row.allowedRoleKeys ?? []);
    setEditUsers(row.allowedUserIds ?? []);
    setEditPermissions(row.allowedPermissions ?? []);
  };

  const handleSaveAccess = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingFile) return;
    setSavingAccess(true);
    setFormError(null);
    try {
      await apiClient.patch(`/supply/files/${editingFile._id}/access`, {
        folder: editFolder,
        branchId: editBranchId,
        visibilityScope: editVisibility,
        allowedRoleKeys: editVisibility === 'ROLE_AND_USER' ? editRoles : [],
        allowedUserIds: editVisibility === 'ROLE_AND_USER' ? editUsers : [],
        allowedPermissions: editVisibility === 'ROLE_AND_USER' ? editPermissions : [],
      });
      const msg = `Updated access policy for "${editingFile.originalName}".`;
      showToast(msg, 'success');
      setEditingFile(null);
      loadFiles();
    } catch (err) {
      const msg = getApiError(err, 'Failed to update file access policy.');
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSavingAccess(false);
    }
  };

  const renderVisibilitySummary = (r: FileRow) => {
    const scope = r.visibilityScope || 'ALL_TENANT';
    if (scope === 'ADMINS_ONLY') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
          <Lock className="w-3 h-3" /> Admins Only
        </span>
      );
    }
    if (scope === 'ROLE_AND_USER') {
      const rolesCnt = r.allowedRoleKeys?.length ?? 0;
      const usersCnt = r.allowedUserIds?.length ?? 0;
      const permsCnt = r.allowedPermissions?.length ?? 0;
      return (
        <div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
            <Shield className="w-3 h-3" /> Restricted ACL
          </span>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {rolesCnt} roles · {usersCnt} users · {permsCnt} perms
          </div>
        </div>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
        All Tenant Users
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenant Files & Document Access Control"
        subtitle={
          accessOptions.canManageAccess
            ? 'Upload tenant or branch documents and govern exactly which roles, users, and permissions can read or download each file.'
            : 'Access tenant and branch documents shared with your role, user account, or permissions.'
        }
      />

       <FormErrorAlert error={formError} />

      {canWrite && (
        <form
          onSubmit={handleUpload}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
            <div className="md:col-span-2">
              <FieldLabel label="Select File (max 10 MB)" required />
              <input
                type="file"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-100 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200"
              />
            </div>
            <div>
              <FieldLabel label="Folder" required />
              <select
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="Invoices & Menus">Invoices &amp; Menus</option>
                <option value="Compliance & Permits">Compliance &amp; Permits</option>
                <option value="Product Media">Product Media</option>
                <option value="HR & Contracts">HR &amp; Contracts</option>
              </select>
            </div>
            <div>
              <FieldLabel label="Branch Scope" />
              <select
                value={uploadBranchId}
                disabled={!hasAllBranchAccess}
                onChange={(e) => setUploadBranchId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              >
                {hasAllBranchAccess && <option value="ALL">All Tenant Branches</option>}
                {branchChoices.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel label="Storage Adapter" />
              <select
                value={storageProvider}
                onChange={(e) => setStorageProvider(e.target.value as 'local' | 'cloud')}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value="local">Local Filesystem</option>
                <option value="cloud">Cloud Bucket Adapter</option>
              </select>
            </div>
          </div>

          {accessOptions.canManageAccess && (
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Read &amp; Visibility Access Policy (Owner / Tenant Admin)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Control who inside {tenant?.name ?? 'this tenant'} can view and download this file.
                  </div>
                </div>
                <select
                  value={uploadVisibility}
                  onChange={(e) => setUploadVisibility(e.target.value as VisibilityScope)}
                  className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  {(Object.keys(SCOPE_LABELS) as VisibilityScope[]).map((scope) => (
                    <option key={scope} value={scope}>
                      {SCOPE_LABELS[scope]}
                    </option>
                  ))}
                </select>
              </div>

              {uploadVisibility === 'ROLE_AND_USER' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Allowed Roles ({uploadRoles.length})
                    </div>
                    {accessOptions.roles.map((role) => (
                      <label key={role.key} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uploadRoles.includes(role.key)}
                          onChange={() => toggleItem(uploadRoles, role.key, setUploadRoles)}
                          className="rounded"
                        />
                        <span className="truncate">{role.name}</span>
                      </label>
                    ))}
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Specific Users ({uploadUsers.length})
                    </div>
                    {accessOptions.users.map((u) => (
                      <label key={u._id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uploadUsers.includes(u._id)}
                          onChange={() => toggleItem(uploadUsers, u._id, setUploadUsers)}
                          className="rounded"
                        />
                        <span className="truncate">{u.name} ({u.roleKey})</span>
                      </label>
                    ))}
                  </div>
                  <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-36 overflow-y-auto space-y-1">
                    <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Required Permissions ({uploadPermissions.length})
                    </div>
                    {accessOptions.permissions.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={uploadPermissions.includes(perm.key)}
                          onChange={() => toggleItem(uploadPermissions, perm.key, setUploadPermissions)}
                          className="rounded"
                        />
                        <span className="truncate font-mono">{perm.key}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
            </button>
          </div>
        </form>
      )}

      <DataTable
        rows={rows}
        rowKey={(r) => r._id}
        loading={loading}
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        filterOptions={['All', 'Invoices & Menus', 'Compliance & Permits', 'Product Media', 'HR & Contracts']}
        activeFilter={folderFilter}
        onFilterChange={(v) => {
          setFolderFilter(v);
          setPage(1);
        }}
        toolbarExtra={
          hasAllBranchAccess && branchChoices.length > 0 ? (
            <select
              value={branchFilter}
              onChange={(e) => {
                setBranchFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="ALL">All Branches</option>
              {branchChoices.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          ) : undefined
        }
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={handleSort}
        meta={meta}
        onPageChange={setPage}
        emptyTitle="No accessible documents found"
        emptySubtitle="Files shared with your tenant, branch, role, or account will appear here."
        columns={[
          {
            key: 'originalName',
            label: 'File Name',
            sortable: true,
            render: (r) => (
              <div>
                <div className="font-medium">{r.originalName}</div>
                <div className="text-xs text-slate-500">{r.mimeType}</div>
              </div>
            ),
          },
          { key: 'folder', label: 'Folder', sortable: true, render: (r) => <span className="text-xs">{r.folder}</span> },
          {
            key: 'branchName',
            label: 'Branch Scope',
            render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.branchName || 'All Branches'}</span>,
          },
          {
            key: 'visibilityScope',
            label: 'Access Policy',
            sortable: true,
            render: (r) => renderVisibilitySummary(r),
          },
          {
            key: 'sizeBytes',
            label: 'Size',
            align: 'right',
            sortable: true,
            render: (r) => <span className="font-mono text-xs">{Math.max(1, Math.round(r.sizeBytes / 1024))} KB</span>,
          },
          {
            key: 'uploadedBy',
            label: 'Uploaded By',
            sortable: true,
            render: (r) => <span className="text-xs">{r.uploadedBy}</span>,
          },
          {
            key: 'actions',
            label: 'Actions',
            align: 'right',
            render: (r) => {
              const canDelete = canWrite && (accessOptions.canManageAccess || r.uploadedByUserId === authUser?.id);
              return (
                <div className="inline-flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleDownload(r)}
                    className="text-xs font-medium text-accent inline-flex items-center gap-1 hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                  {accessOptions.canManageAccess && (
                    <button
                      type="button"
                      onClick={() => openEditAccess(r)}
                      className="text-xs font-medium text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1 hover:underline"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Access</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeletingFile(r)}
                      className="text-xs text-red-600 inline-flex items-center gap-1 hover:underline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              );
            },
          },
        ]}
      />

      <Modal
        isOpen={Boolean(editingFile)}
        onClose={() => setEditingFile(null)}
        title={editingFile ? `Manage Access — ${editingFile.originalName}` : 'Manage File Access'}
        subtitle="Restrict or grant read/download access by visibility scope, branch, role, specific user, or permission."
        maxWidthClass="max-w-2xl"
      >
        {editingFile && (
          <form onSubmit={handleSaveAccess} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Folder</label>
                <select
                  value={editFolder}
                  onChange={(e) => setEditFolder(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="Invoices & Menus">Invoices &amp; Menus</option>
                  <option value="Compliance & Permits">Compliance &amp; Permits</option>
                  <option value="Product Media">Product Media</option>
                  <option value="HR & Contracts">HR &amp; Contracts</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Branch Scope</label>
                <select
                  value={editBranchId}
                  onChange={(e) => setEditBranchId(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="ALL">All Tenant Branches</option>
                  {branchChoices.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Visibility Policy</label>
              <select
                value={editVisibility}
                onChange={(e) => setEditVisibility(e.target.value as VisibilityScope)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {(Object.keys(SCOPE_LABELS) as VisibilityScope[]).map((scope) => (
                  <option key={scope} value={scope}>
                    {SCOPE_LABELS[scope]}
                  </option>
                ))}
              </select>
            </div>

            {editVisibility === 'ROLE_AND_USER' && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto space-y-1">
                  <div className="text-[11px] font-semibold mb-1">Allowed Roles ({editRoles.length})</div>
                  {accessOptions.roles.map((role) => (
                    <label key={role.key} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editRoles.includes(role.key)}
                        onChange={() => toggleItem(editRoles, role.key, setEditRoles)}
                        className="rounded"
                      />
                      <span className="truncate">{role.name}</span>
                    </label>
                  ))}
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto space-y-1">
                  <div className="text-[11px] font-semibold mb-1">Specific Users ({editUsers.length})</div>
                  {accessOptions.users.map((u) => (
                    <label key={u._id} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editUsers.includes(u._id)}
                        onChange={() => toggleItem(editUsers, u._id, setEditUsers)}
                        className="rounded"
                      />
                      <span className="truncate">{u.name}</span>
                    </label>
                  ))}
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto space-y-1">
                  <div className="text-[11px] font-semibold mb-1">Permissions ({editPermissions.length})</div>
                  {accessOptions.permissions.map((perm) => (
                    <label key={perm.key} className="flex items-center gap-2 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editPermissions.includes(perm.key)}
                        onChange={() => toggleItem(editPermissions, perm.key, setEditPermissions)}
                        className="rounded"
                      />
                      <span className="truncate font-mono">{perm.key}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingFile(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingAccess}
                className="btn-accent px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50"
              >
                {savingAccess ? 'Saving...' : 'Save Access Policy'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deletingFile)}
        title="Delete File"
        message={`Are you sure you want to permanently delete "${deletingFile?.originalName}"? This action cannot be undone.`}
        confirmLabel="Delete File"
        isDestructive={true}
        onConfirm={() => void handleDeleteConfirmed()}
        onClose={() => setDeletingFile(null)}
      />
    </div>
  );
}
