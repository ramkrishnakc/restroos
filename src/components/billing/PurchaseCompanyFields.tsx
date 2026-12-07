import type { PurchaseCompanyDetailsDTO } from '@restro/shared';
import { Building2, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

export interface PurchaseCompanyValues {
  companyName: string;
  companyNumber: string;
  companyAddress: string;
  companyDetailAddress: string;
  companyPanVat: string;
  companyContactPerson: string;
  companyContactPhone: string;
}

export const EMPTY_PURCHASE_COMPANY: PurchaseCompanyValues = {
  companyName: '',
  companyNumber: '',
  companyAddress: '',
  companyDetailAddress: '',
  companyPanVat: '',
  companyContactPerson: '',
  companyContactPhone: '',
};

export function hasPurchaseCompanyDetails(val?: Partial<PurchaseCompanyDetailsDTO> | null): boolean {
  if (!val) return false;
  return Boolean(
    val.companyName?.trim() ||
      val.companyNumber?.trim() ||
      val.companyAddress?.trim() ||
      val.companyDetailAddress?.trim() ||
      val.companyPanVat?.trim() ||
      val.companyContactPerson?.trim() ||
      val.companyContactPhone?.trim(),
  );
}

interface PurchaseCompanyFieldsProps {
  value: PurchaseCompanyValues;
  onChange: (next: PurchaseCompanyValues) => void;
  defaultExpanded?: boolean;
  compact?: boolean;
  title?: string;
}

export function PurchaseCompanyFields({
  value,
  onChange,
  defaultExpanded = false,
  compact = false,
  title = 'Purchase Company / B2B Billing Details',
}: PurchaseCompanyFieldsProps) {
  const [expanded, setExpanded] = useState(
    () => defaultExpanded || hasPurchaseCompanyDetails(value),
  );
  const isFilled = hasPurchaseCompanyDetails(value);

  const patch = (field: keyof PurchaseCompanyValues, nextVal: string) => {
    onChange({ ...value, [field]: nextVal });
  };

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/80 dark:bg-slate-950/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/50 transition-colors"
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <Building2 className="w-3.5 h-3.5 text-accent shrink-0" />
          <span className="truncate">{title}</span>
          {isFilled && (
            <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded">
              Added
            </span>
          )}
        </span>
        {expanded ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div
          className={`p-3 pt-2 border-t border-slate-200 dark:border-slate-800 grid ${
            compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3'
          } gap-2.5`}
        >
          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Purchase Company Name
            </label>
            <input
              type="text"
              value={value.companyName}
              onChange={(e) => patch('companyName', e.target.value)}
              placeholder="e.g. Himalayan Traders Pvt. Ltd."
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Company Number (Reg / Office Tel)
            </label>
            <input
              type="text"
              value={value.companyNumber}
              onChange={(e) => patch('companyNumber', e.target.value)}
              placeholder="e.g. 01-4429100 / REG-8821"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Company PAN / VAT No.
            </label>
            <input
              type="text"
              value={value.companyPanVat}
              onChange={(e) => patch('companyPanVat', e.target.value)}
              placeholder="e.g. 609812345"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Company Address
            </label>
            <input
              type="text"
              value={value.companyAddress}
              onChange={(e) => patch('companyAddress', e.target.value)}
              placeholder="City, Street / Ward"
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div className={compact ? 'sm:col-span-2' : 'md:col-span-2'}>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Detail Address &amp; Landmarks
            </label>
            <input
              type="text"
              value={value.companyDetailAddress}
              onChange={(e) => patch('companyDetailAddress', e.target.value)}
              placeholder="Building, floor, opposite / near landmark..."
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Contact Person Name
            </label>
            <input
              type="text"
              value={value.companyContactPerson}
              onChange={(e) => patch('companyContactPerson', e.target.value)}
              placeholder="e.g. Ramesh Adhikari"
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>

          <div>
            <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
              Contact Person Phone
            </label>
            <input
              type="tel"
              value={value.companyContactPhone}
              onChange={(e) => patch('companyContactPhone', e.target.value)}
              placeholder="e.g. +977 98XXXXXXXX"
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
          </div>
        </div>
      )}
    </div>
  );
}
