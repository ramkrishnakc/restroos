import { Camera, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { apiClient } from '../services/api';
import { useAppDispatch, useAppSelector } from '../store';
import { updateUserAction } from '../store/actions';
import { selectAuthUser } from '../store/selectors';
import { DEFAULT_AVATAR } from '../types';

export function ProfilePage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector(selectAuthUser);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [is2faEnabled, setIs2faEnabled] = useState(user?.isTwoFactorEnabled ?? false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [toggling2fa, setToggling2fa] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMessage('');
    setError('');
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post('/auth/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.avatarUrl) {
        dispatch(updateUserAction({ avatarUrl: res.data.avatarUrl }));
        setMessage('Profile picture updated successfully.');
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to upload profile picture. Use PNG, JPG, or JPEG under 5 MB.');
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleToggle2fa = async (enabled: boolean) => {
    setMessage('');
    setError('');
    setToggling2fa(true);
    try {
      const res = await apiClient.patch('/auth/2fa-toggle', { enabled });
      setIs2faEnabled(res.data.isTwoFactorEnabled);
      dispatch(updateUserAction({ isTwoFactorEnabled: res.data.isTwoFactorEnabled }));
      setMessage(
        res.data.isTwoFactorEnabled
          ? res.data.mailerConfigured === false
            ? 'Email 2FA enabled. Configure GMAIL_USER and GMAIL_APP_PASSWORD in your environment before signing in.'
            : 'Two-factor authentication enabled successfully.'
          : 'Two-factor authentication disabled.'
      );
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to update two-factor authentication.');
    } finally {
      setToggling2fa(false);
    }
  };

  const handleSendVerification = async () => {
    setMessage('');
    setError('');
    setSendingVerification(true);
    try {
      const res = await apiClient.post('/auth/send-verification');
      if (res.data?.isEmailVerified) {
        dispatch(updateUserAction({ isEmailVerified: true }));
      }
      setMessage(res.data?.message || 'Verification email sent.');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to send verification email.');
    } finally {
      setSendingVerification(false);
    }
  };

  const handleSave = async (e: React.SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      const res = await apiClient.patch('/auth/profile', {
        name,
        phone,
        ...(newPassword ? { currentPassword, newPassword } : {}),
      });
      dispatch(
        updateUserAction({
          name: res.data.name,
          phone: res.data.phone,
          avatarUrl: res.data.avatarUrl,
        })
      );
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Profile updated and verified.');
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Security Settings"
        subtitle="Manage your personal profile picture, contact details, email verification, Email 2FA security, and account password."
      />

      <div className="max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-4">
            <div className="relative">
              <img
                src={user?.avatarUrl || DEFAULT_AVATAR}
                alt={user?.name}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700"
              />
              {uploadingAvatar && (
                <div className="absolute inset-0 rounded-full bg-slate-950/60 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                </div>
              )}
            </div>
            <div>
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {user?.name}
              </div>
              <div className="text-xs text-slate-500">
                {user?.email} · {user?.roleName}
              </div>
            </div>
          </div>

          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleAvatarUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{uploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
            </button>
          </div>
        </div>

        {message && (
          <div className="px-4 py-2.5 text-xs text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg">
            {message}
          </div>
        )}
        {error && (
          <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 dark:bg-red-950/40 dark:text-red-300 rounded-lg">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-lg">
                <MailCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Email Verification
                </div>
                <div className="text-[11px] text-slate-500">
                  {user?.isEmailVerified
                    ? 'Your email address is verified.'
                    : 'Verify your work email address to receive security links.'}
                </div>
              </div>
            </div>
            {user?.isEmailVerified ? (
              <span className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white">
                Verified
              </span>
            ) : (
              <button
                type="button"
                disabled={sendingVerification}
                onClick={handleSendVerification}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-700 disabled:opacity-50"
              >
                {sendingVerification ? 'Sending...' : 'Send Verification Link'}
              </button>
            )}
          </div>

          <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-lg">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Two-Factor Authentication (Email 2FA)
                </div>
                <div className="text-[11px] text-slate-500">
                  Require 6-digit email verification code upon login
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={toggling2fa}
              onClick={() => handleToggle2fa(!is2faEnabled)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                is2faEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300'
              }`}
            >
              {toggling2fa ? 'Updating...' : is2faEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="full-name" className="block text-xs font-medium mb-1">
                Full Name
              </label>
              <input
                id="full-name"
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-xs font-medium mb-1">
                Phone Number
              </label>
              <input
                id="phone"
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Change Password (optional)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="current-password" className="block text-xs font-medium mb-1">
                  Current Password
                </label>
                <input
                  id="current-password"
                  type="password"
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="new-password" className="block text-xs font-medium mb-1">
                  New Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="btn-accent px-5 py-2 text-xs font-medium rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
