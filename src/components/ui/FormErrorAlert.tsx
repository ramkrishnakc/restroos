import { AlertCircle } from 'lucide-react';

interface FormErrorAlertProps {
  error?: string | null;
}

export function FormErrorAlert({ error }: FormErrorAlertProps) {
  if (!error) return null;

  return (
    <div className="flex items-start gap-2.5 p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 text-xs">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
      <div className="flex-1 font-medium leading-relaxed">{error}</div>
    </div>
  );
}

export function FieldLabel({
  label,
  required = false,
  className = '',
}: {
  label: string;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className={`block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1 ${className}`}>
      {label}
      {required && <span className="text-red-500 ml-0.5" title="Required field">*</span>}
    </label>
  );
}
