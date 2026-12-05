import { Link, useLocation } from 'react-router-dom';
import { useAppSelector } from '../../store';
import { selectAuthUser, selectIsSuperAdmin } from '../../store/selectors';

const ACCOUNTING_LINKS = [
  { to: '/accounting', label: 'Accounting Overview', perms: ['accounting:read'] },
  { to: '/accounting/ledgers', label: 'General Ledgers', perms: ['accounting:read'] },
  { to: '/accounting/chart-of-accounts', label: 'Chart of Accounts', perms: ['accounting:read'] },
  { to: '/accounting/invoices', label: 'AR & AP Invoices', perms: ['accounting:read'] },
  { to: '/accounting/journals', label: 'Journals', perms: ['accounting:read'] },
  { to: '/accounting/periods', label: 'Fiscal Periods', perms: ['accounting:read', 'periods:manage'] },
  { to: '/reconciliation', label: 'Reconciliation', perms: ['reconciliation:manage', 'accounting:read'] },
  { to: '/accounting/taxes', label: 'Taxes & VAT', perms: ['accounting:read', 'taxes:manage'] },
];

export function AccountingNav() {
  const { pathname } = useLocation();
  const user = useAppSelector(selectAuthUser);
  const isSuperAdmin = useAppSelector(selectIsSuperAdmin);
  const perms = new Set(user?.permissions ?? []);
  const isPlatform = isSuperAdmin || perms.has('platform:manage');

  const visibleLinks = ACCOUNTING_LINKS.filter(
    (link) => isPlatform || link.perms.some((p) => perms.has(p))
  );

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-3">
      {visibleLinks.map((item) => {
        const active = pathname === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              active
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
