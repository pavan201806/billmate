import { Link } from 'react-router-dom';
import { MOCK_RECENT_TRANSACTIONS, type RecentTransactionRow } from '../data/mockDashboardData';

const STATUS_BADGE_CLASSES: Record<RecentTransactionRow['status'], string> = {
  Paid: 'bg-success-container text-on-success-container',
  Partial: 'bg-warning-container text-on-warning-container',
  Pending: 'bg-light-error-container text-light-on-error-container',
};

const STATUS_DOT_CLASSES: Record<RecentTransactionRow['status'], string> = {
  Paid: 'bg-success',
  Partial: 'bg-warning',
  Pending: 'bg-light-error',
};

export function RecentTransactionsCard() {
  return (
    <section
      aria-labelledby="recent-transactions-heading"
      className="bg-light-surface border border-light-outline-variant rounded-md shadow-sm flex flex-col min-w-0 overflow-hidden"
    >
      <div className="p-gutter-lg border-b border-light-outline-variant flex items-start justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h2
            id="recent-transactions-heading"
            className="font-headline text-headline-sm text-light-on-surface"
          >
            Recent Transactions
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Latest sample retail and wholesale bills layout preview
          </p>
        </div>
        <Link
          to="/billing/history"
          className="font-label text-label-md text-light-primary hover:underline whitespace-nowrap shrink-0"
        >
          View All Bills
        </Link>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                Bill Number
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                Customer Name
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                Bill Amount
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                Amount Paid
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                Outstanding Amount
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap">
                Payment Status
              </th>
              <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant whitespace-nowrap text-right">
                Date
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {MOCK_RECENT_TRANSACTIONS.map((row) => (
              <tr
                key={row.billNumber}
                className="hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-primary whitespace-nowrap">
                  {row.billNumber}
                </td>
                <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface whitespace-nowrap">
                  {row.customerName}
                </td>
                <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface tabular-nums text-right whitespace-nowrap">
                  {row.billAmount}
                </td>
                <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface tabular-nums text-right whitespace-nowrap">
                  {row.amountPaid}
                </td>
                <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface tabular-nums text-right whitespace-nowrap">
                  {row.outstandingAmount}
                </td>
                <td className="px-gutter-md py-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label text-label-sm ${STATUS_BADGE_CLASSES[row.status]}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${STATUS_DOT_CLASSES[row.status]}`}
                      aria-hidden="true"
                    />
                    {row.status}
                  </span>
                </td>
                <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums text-right whitespace-nowrap">
                  {row.date}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
