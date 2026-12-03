export function StatusIndicator({ status }: { status: string }) {
  const s = status || 'Active';
  let dotColor = 'bg-slate-400';
  let textColor = 'text-slate-600 dark:text-slate-400';

  if (['Approved', 'Received', 'Passed', 'Matched', 'Paid', 'Credited', 'Active', 'Converted'].includes(s)) {
    dotColor = 'bg-emerald-500';
    textColor = 'text-emerald-700 dark:text-emerald-400';
  } else if (['Ordered', 'Submitted', 'Shipped', 'Issued', 'Partially Received', 'Partially Paid'].includes(s)) {
    dotColor = 'bg-blue-500';
    textColor = 'text-blue-700 dark:text-blue-400';
  } else if (['Pending Approval', 'Partial Hold', 'Variance', 'On Hold', 'Urgent', 'High'].includes(s)) {
    dotColor = 'bg-amber-500';
    textColor = 'text-amber-700 dark:text-amber-400';
  } else if (['Overdue', 'Rejected', 'Cancelled', 'Failed', 'Disputed', 'Unmatched'].includes(s)) {
    dotColor = 'bg-rose-500';
    textColor = 'text-rose-700 dark:text-rose-400';
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${textColor}`}>
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
      <span>{s}</span>
    </span>
  );
}
