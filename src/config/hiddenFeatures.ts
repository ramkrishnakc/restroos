/**
 * Temporarily hidden UI features (kept intact in the codebase for future re-enablement).
 * Remove an entry or set it to `false` to surface the feature again.
 */
export const HIDDEN_FEATURE_PREFIXES: readonly string[] = [
  '/analytics', // 1. Role Analytics
  '/support', // 2. Support Help Desk
  '/online-orders', // 3. Online Orders
  '/delivery', // 4. Delivery Dispatch
  '/hr', // 5. HR Management
  '/employees', // 6. Employees
  '/attendance', // 7. Attendance
  '/leave', // 8. Leave Management
  '/reconciliation', // 9. Reconciliation
  '/customers', // 10. Customers & Marketing
  '/notifications', // 11. Alerts, Audit & Logs
  '/offline-sync', // 12. Offline & Sync
  '/accounting', // 13. Accounting features (Overview, Ledgers, CoA, Invoices, Journals, Periods, Taxes)
  '/production', // 14. Production & Prep
  '/catering', // 15. Catering Events
  '/payroll', // 16. Payroll Management
  '/procurement', // 17. Procurement & POs
];

export function isFeatureHidden(path: string): boolean {
  return HIDDEN_FEATURE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}
