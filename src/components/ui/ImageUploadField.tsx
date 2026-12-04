import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { apiClient } from '../../services/api';

interface ImageUploadFieldProps {
  readonly label?: string;
  readonly value: string;
  readonly onChange: (url: string) => void;
  readonly endpoint: string;
  readonly fallbackImage?: string;
  readonly compact?: boolean;
}

const getText = (v: string) => (v ? 'Change Picture' : 'Upload Picture');

export function ImageUploadField({
  label = 'Product Picture',
  value,
  onChange,
  endpoint,
  fallbackImage = '/src/assets/images/restro_woodfired_bistro_1796012070925.jpg',
  compact = false,
}: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post(endpoint, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = res.data?.imageUrl || res.data?.avatarUrl || '';
      if (url) onChange(url);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      setError(msg || 'Failed to upload image. Use PNG, JPG, or JPEG under 5MB.');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-1.5">
      {label && <label className="block text-xs font-medium">{label}</label>}
      <div className="flex items-center gap-3 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
        <img
          src={value || fallbackImage}
          alt={label}
          referrerPolicy="no-referrer"
          className={`${compact ? 'w-11 h-11' : 'w-14 h-14'} rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white`}
        />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImagePlus className="w-3.5 h-3.5" />
              )}
              <span>{uploading ? 'Uploading...' : getText(value)}</span>
            </button>
            {value && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="inline-flex items-center gap-1 px-2 py-1.5 text-[11px] text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
              >
                <Trash2 className="w-3 h-3" />
                <span>Remove</span>
              </button>
            )}
          </div>
          <div className="text-[11px] text-slate-500 truncate">
            {value || 'PNG, JPG or JPEG up to 5 MB'}
          </div>
          {error && <div className="text-[11px] text-red-600">{error}</div>}
        </div>
      </div>
    </div>
  );
}
