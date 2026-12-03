import { resolveCurrencySymbol } from '@restro/shared';
import { useAppSelector } from '../store';
import type { TenantRecord } from '../store/actions';
import { selectActiveTenant } from '../store/selectors';

export function getCurrencySymbol(tenant?: Partial<TenantRecord> | null): string {
  return resolveCurrencySymbol(tenant?.currency || 'NPR', tenant?.currencySymbol);
}

export function formatMoney(
  amount: number | string | undefined | null,
  tenant?: Partial<TenantRecord> | null,
  decimals = 2,
): string {
  const num = Number(amount) || 0;
  const sym = getCurrencySymbol(tenant);
  const abs = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const prefix = sym.length > 1 && !sym.endsWith(' ') ? `${sym} ` : sym;
  return num < 0 ? `-${prefix}${abs}` : `${prefix}${abs}`;
}

export function formatSignedMoney(
  amount: number | string | undefined | null,
  tenant?: Partial<TenantRecord> | null,
  decimals = 2,
): string {
  const num = Number(amount) || 0;
  const formatted = formatMoney(Math.abs(num), tenant, decimals);
  return num >= 0 ? `+${formatted}` : `-${formatted}`;
}

export function useCurrency() {
  const tenant = useAppSelector(selectActiveTenant);
  const symbol = getCurrencySymbol(tenant);
  const code = (tenant?.currency || 'NPR').toUpperCase();
  return {
    code,
    symbol,
    format: (amount: number | string | undefined | null, decimals = 2) => formatMoney(amount, tenant, decimals),
    formatSigned: (amount: number | string | undefined | null, decimals = 2) => formatSignedMoney(amount, tenant, decimals),
  };
}
