import { useCallback, useEffect, useMemo, useState } from 'react';
import { getApiBase } from '../apiBase';
import { authFetch, isCollector, isManagerOrAdmin } from '../auth';
import PoChequeActionModal from './PoChequeActionModal';
import ChequeCalendarSection from './ChequeCalendarSection';
import { buildChequeCalendarItems } from './chequeCalendar';
import { buildChequeTableRows, depositQueueRowKey } from './paymentCheques';
import { buildPendingPoOutgoingRows } from './poChequeDisplay';
import { downloadPendingPoChequesPdf } from './pendingPoChequesPdf';
import { DEFAULT_SHOP_NAME } from '../shopConfig';
import {
  LoadingSpinner,
  TableFiltersBar,
  filterControl,
  filterLabel,
  mobileCardList,
  MobileRowCard,
  rowMatchesQuery,
  scrollTableWrap,
  stickyFirstTd,
  stickyFirstTh,
  stickyThead,
} from './tableToolbar';

const apiRoot = getApiBase() || '';

function money(n) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'LKR',
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function buildIncomingPendingRows(payments) {
  return buildChequeTableRows(payments, (p, c, flat) => {
    if (c.chequeDeposited || c.chequeReturned) return null;
    return {
      rowKey: depositQueueRowKey({ id: p.id, chequeId: c.id }),
      customerName: String(p.customerName ?? '').trim() || '—',
      billNumber: p.billNumber != null ? String(p.billNumber) : '—',
      chequeNumber: flat.chequeNumber,
      chequeDate: flat.chequeDate,
      amount: flat.amount,
    };
  }).sort((a, b) => {
    const d = a.chequeDate.localeCompare(b.chequeDate);
    if (d !== 0) return d;
    return a.rowKey.localeCompare(b.rowKey);
  });
}

function SectionSummary({ label, total, count, countLabel, tone }) {
  const isAmber = tone === 'amber';
  return (
    <div
      className={`rounded-xl p-4 ring-1 ${isAmber ? 'bg-amber-50 ring-amber-100' : 'bg-violet-50 ring-violet-100'}`}
    >
      <p
        className={`text-xs font-semibold uppercase tracking-wide ${isAmber ? 'text-amber-800' : 'text-violet-700'}`}
      >
        {label}
      </p>
      <p className={`mt-1 text-xl font-bold tabular-nums ${isAmber ? 'text-amber-900' : 'text-violet-900'}`}>
        {money(total)}
      </p>
      <p className={`mt-0.5 text-xs ${isAmber ? 'text-amber-700' : 'text-violet-600'}`}>
        {count} {countLabel}
      </p>
    </div>
  );
}

function IncomingChequeSection({ rows, search }) {
  const filteredRows = useMemo(
    () =>
      rows.filter((row) =>
        rowMatchesQuery(search, [
          row.customerName,
          row.billNumber,
          row.chequeNumber,
          row.chequeDate,
          row.amount,
        ]),
      ),
    [rows, search],
  );

  const totalAmount = useMemo(
    () => filteredRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [filteredRows],
  );

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-bold text-slate-900">Cheques to deposit</h2>
        <p className="mt-0.5 text-sm text-slate-500">
          Customer cheques received and not yet marked as deposited at the bank.
        </p>
      </div>

      <SectionSummary
        label="Pending deposit total"
        total={totalAmount}
        count={filteredRows.length}
        countLabel={`cheque${filteredRows.length === 1 ? '' : 's'} awaiting bank deposit`}
        tone="violet"
      />

      <div className={mobileCardList}>
        {filteredRows.length === 0 ? (
          <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-100">
            {rows.length === 0 ? 'No cheques pending deposit.' : 'No matches.'}
          </p>
        ) : (
          filteredRows.map((row) => (
            <MobileRowCard
              key={row.rowKey}
              title={row.customerName}
              subtitle={`Bill #${row.billNumber} · Cheque #${row.chequeNumber}`}
              fields={[
                { label: 'Cheque date', value: row.chequeDate || '—' },
                { label: 'Amount', value: money(row.amount) },
              ]}
            />
          ))
        )}
      </div>
      <div className={`hidden sm:block ${scrollTableWrap}`}>
        <table className="w-full min-w-[640px] data-table border-separate border-spacing-0 text-left text-sm">
          <thead className={stickyThead}>
            <tr className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              <th className={`px-3 py-3 ${stickyFirstTh}`}>Customer</th>
              <th className="px-3 py-3 font-mono">Bill #</th>
              <th className="px-3 py-3 font-mono">Cheque #</th>
              <th className="px-3 py-3">Cheque date</th>
              <th className="px-3 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-sm text-slate-500">
                  {rows.length === 0 ? 'No cheques pending deposit.' : 'No matches.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.rowKey} className="hover:bg-slate-50/80">
                  <td className={`max-w-[180px] px-3 py-3 font-medium text-slate-900 ${stickyFirstTd}`}>
                    <span className="line-clamp-2">{row.customerName}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs tabular-nums">
                    {row.billNumber}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{row.chequeNumber}</td>
                  <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">
                    {row.chequeDate || '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-violet-800">
                    {money(row.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function companyMatches(row, companyId, companies) {
  if (!companyId) return true;
  if (String(row.distributorId ?? '').trim() === companyId) return true;
  const company = companies.find((c) => c.id === companyId);
  const companyName = String(company?.name ?? '').trim();
  if (!companyName) return false;
  return String(row.distributorName ?? '').trim() === companyName;
}

function OutgoingPoChequeSection({
  rows,
  search,
  canAct,
  onChequeAction,
  companies,
  companyFilter,
  onCompanyFilterChange,
  selectedCompanyName,
  shopName,
}) {
  const companyRows = useMemo(() => {
    if (!companyFilter) return rows;
    return rows.filter((row) => companyMatches(row, companyFilter, companies));
  }, [rows, companyFilter, companies]);

  const filteredRows = useMemo(
    () =>
      companyRows.filter((row) =>
        rowMatchesQuery(search, [
          row.product,
          row.distributorName,
          row.poNumber,
          row.chequeNumber,
          row.bankLabel,
          row.chequeDate,
          row.amount,
        ]),
      ),
    [companyRows, search],
  );

  const totalAmount = useMemo(
    () => filteredRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
    [filteredRows],
  );

  const handleDownloadPdf = () => {
    try {
      downloadPendingPoChequesPdf({
        rows: filteredRows,
        shopName: shopName || DEFAULT_SHOP_NAME,
        filters: {
          company: selectedCompanyName,
          search,
        },
      });
    } catch {
      window.alert('Could not build the purchase cheques PDF.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900">Cheques issued for purchases</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Purchase order cheques before their converting date — money going out when they clear.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={filteredRows.length === 0}
          className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          Download PDF
        </button>
      </div>

      <TableFiltersBar
        hint={
          companyRows.length > 0
            ? `Showing ${filteredRows.length} of ${companyRows.length} cheque${
                companyRows.length === 1 ? '' : 's'
              }${selectedCompanyName ? ` · ${selectedCompanyName}` : ''}`
            : null
        }
      >
        <label className={filterLabel}>
          Company
          <select
            value={companyFilter}
            onChange={(e) => onCompanyFilterChange(e.target.value)}
            className={filterControl}
          >
            <option value="">All companies</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </label>
      </TableFiltersBar>

      <SectionSummary
        label="Pending outgoing total"
        total={totalAmount}
        count={filteredRows.length}
        countLabel={`PO cheque${filteredRows.length === 1 ? '' : 's'} not yet converted`}
        tone="amber"
      />

      <div className={mobileCardList}>
        {filteredRows.length === 0 ? (
          <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-100">
            {rows.length === 0
              ? 'No pending PO cheques.'
              : companyRows.length === 0
                ? 'No cheques match this company.'
                : 'No matches.'}
          </p>
        ) : (
          filteredRows.map((row) => (
            <MobileRowCard
              key={row.rowKey}
              title={row.product}
              subtitle={`${row.distributorName} · ${row.bankLabel}`}
              fields={[
                { label: 'Converting date', value: row.chequeDate || '—' },
                { label: 'Cheque #', value: row.chequeNumber },
                { label: 'Amount', value: money(row.amount) },
                ...(row.chequeAction === 'hold' ? [{ label: 'Status', value: `Held until ${row.holdUntil || row.chequeDate}` }] : []),
              ]}
              actions={
                canAct && row.paymentType === 'cheque' ? (
                  <button
                    type="button"
                    onClick={() => onChequeAction?.(row)}
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                  >
                    Return cheque
                  </button>
                ) : null
              }
            />
          ))
        )}
      </div>
      <div className={`hidden sm:block ${scrollTableWrap}`}>
        <table className="w-full min-w-[720px] data-table border-separate border-spacing-0 text-left text-sm">
          <thead className={stickyThead}>
            <tr className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              <th className={`px-3 py-3 ${stickyFirstTh}`}>Product</th>
              <th className="px-3 py-3">Distributor</th>
              <th className="px-3 py-3">Bank · Cheque #</th>
              <th className="px-3 py-3">Converting date</th>
              <th className="px-3 py-3 text-right">Amount</th>
              {canAct ? <th className="px-3 py-3 text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={canAct ? 6 : 5} className="px-3 py-10 text-center text-sm text-slate-500">
                  {rows.length === 0
                    ? 'No pending PO cheques.'
                    : companyRows.length === 0
                      ? 'No cheques match this company.'
                      : 'No matches.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.rowKey} className="hover:bg-slate-50/80">
                  <td className={`max-w-[160px] px-3 py-3 font-medium text-slate-900 ${stickyFirstTd}`}>
                    <span className="line-clamp-2">{row.product}</span>
                  </td>
                  <td className="max-w-[160px] px-3 py-3 text-slate-700">
                    <span className="line-clamp-2">{row.distributorName}</span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs">{row.bankLabel}</td>
                  <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-600">
                    <div>{row.chequeDate || '—'}</div>
                    {row.chequeAction === 'hold' ? (
                      <div className="text-[11px] font-medium text-amber-800">Held until {row.holdUntil || row.chequeDate}</div>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-amber-900">
                    {money(row.amount)}
                  </td>
                  {canAct ? (
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      {row.paymentType === 'cheque' ? (
                        <button
                          type="button"
                          onClick={() => onChequeAction?.(row)}
                          className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                        >
                          Return cheque
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function PendingChequesPage() {
  const collectorView = isCollector();
  const [incomingRows, setIncomingRows] = useState([]);
  const [outgoingRows, setOutgoingRows] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [companies, setCompanies] = useState([]);
  const [shopName, setShopName] = useState('');
  const [bankAccounts, setBankAccounts] = useState([]);
  const [chequeAction, setChequeAction] = useState(null);
  const canAct = isManagerOrAdmin();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payRes = await authFetch(`${apiRoot}/api/payments`);
      if (!payRes.ok) throw new Error('Failed to load payments');
      const payments = await payRes.json();
      const paymentList = Array.isArray(payments) ? payments : [];
      setIncomingRows(buildIncomingPendingRows(paymentList));

      if (collectorView) {
        setOutgoingRows([]);
        setCalendarItems([]);
        setCompanies([]);
        setShopName('');
        return;
      }

      const [poRes, shopRes, companyRes, ownerRes, distRes] = await Promise.all([
        authFetch(`${apiRoot}/api/purchase-orders`),
        authFetch(`${apiRoot}/api/shop`),
        authFetch(`${apiRoot}/api/cash-book-entries?category=company_cheque`),
        authFetch(`${apiRoot}/api/cash-book-entries?category=owner_share`),
        authFetch(`${apiRoot}/api/distributors`),
      ]);
      const purchaseOrders = poRes.ok ? await poRes.json() : [];
      const shopData = shopRes.ok ? await shopRes.json() : {};
      const accounts = Array.isArray(shopData.bankAccounts) ? shopData.bankAccounts : [];
      setBankAccounts(accounts);
      setShopName(String(shopData.shopName ?? '').trim());
      const distributorList = distRes.ok ? await distRes.json() : [];
      const nextCompanies = (Array.isArray(distributorList) ? distributorList : [])
        .map((d) => ({
          id: String(d?.id ?? '').trim(),
          name: String(d?.name ?? '').trim(),
        }))
        .filter((d) => d.id && d.name);
      setCompanies(nextCompanies);
      const poList = Array.isArray(purchaseOrders) ? purchaseOrders : [];
      setOutgoingRows(buildPendingPoOutgoingRows(poList, accounts));

      const companyCheques = companyRes.ok ? await companyRes.json() : [];
      const ownerCheques = ownerRes.ok ? await ownerRes.json() : [];
      setCalendarItems(
        buildChequeCalendarItems({
          payments: paymentList,
          companyCheques: Array.isArray(companyCheques) ? companyCheques : [],
          ownerCheques: Array.isArray(ownerCheques) ? ownerCheques : [],
          purchaseOrders: poList,
          bankAccounts: accounts,
        }),
      );
    } catch (e) {
      setError(e.message || 'Could not load data');
      setIncomingRows([]);
      setOutgoingRows([]);
      setCalendarItems([]);
      setCompanies([]);
      setShopName('');
    } finally {
      setLoading(false);
    }
  }, [collectorView]);

  useEffect(() => {
    load();
  }, [load]);

  const companyOutgoingRows = useMemo(() => {
    if (collectorView || !companyFilter) return outgoingRows;
    return outgoingRows.filter((row) => companyMatches(row, companyFilter, companies));
  }, [collectorView, outgoingRows, companyFilter, companies]);

  const filteredCalendarItems = useMemo(() => {
    if (collectorView || !companyFilter) return calendarItems;
    return calendarItems.filter(
      (item) => item.kind !== 'outgoing' || companyMatches(item, companyFilter, companies),
    );
  }, [collectorView, calendarItems, companyFilter, companies]);

  const totalCount = collectorView ? incomingRows.length : incomingRows.length + outgoingRows.length;
  const filteredIncomingCount = useMemo(() => {
    if (!search.trim()) return incomingRows.length;
    return incomingRows.filter((row) =>
      rowMatchesQuery(search, [
        row.customerName,
        row.billNumber,
        row.chequeNumber,
        row.chequeDate,
        row.amount,
      ]),
    ).length;
  }, [incomingRows, search]);
  const filteredOutgoingCount = useMemo(() => {
    if (collectorView) return 0;
    if (!search.trim()) return companyOutgoingRows.length;
    return companyOutgoingRows.filter((row) =>
      rowMatchesQuery(search, [
        row.product,
        row.distributorName,
        row.poNumber,
        row.chequeNumber,
        row.bankLabel,
        row.chequeDate,
        row.amount,
      ]),
    ).length;
  }, [collectorView, companyOutgoingRows, search]);
  const filteredTotalCount = collectorView ? filteredIncomingCount : filteredIncomingCount + filteredOutgoingCount;
  const selectedCompanyName = companies.find((c) => c.id === companyFilter)?.name || '';

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-500">
        {collectorView
          ? 'Customer cheques received and not yet marked as deposited at the bank.'
          : 'Month calendar of converting dates, then incoming cheques waiting to be deposited and outgoing PO cheques that have not yet converted.'}
      </p>

      {error ? (
        <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner size="lg" />
        </div>
      ) : (
        <div className="space-y-10">
          <div className="space-y-6">
            <TableFiltersBar
              hint={
                totalCount > 0
                  ? collectorView
                    ? `${filteredTotalCount} pending cheque${filteredTotalCount === 1 ? '' : 's'} awaiting deposit`
                    : `${filteredTotalCount} pending cheque${filteredTotalCount === 1 ? '' : 's'} · ${filteredIncomingCount} to deposit · ${filteredOutgoingCount} PO${
                        selectedCompanyName ? ` · ${selectedCompanyName}` : ''
                      }`
                  : null
              }
            >
              {!collectorView ? (
                <label className={filterLabel}>
                  Company
                  <select
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                    className={filterControl}
                  >
                    <option value="">All companies</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label className={filterLabel}>
                Search
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    collectorView ? 'Customer, bill #, cheque #…' : 'Customer, product, company, cheque #, bank…'
                  }
                  className={filterControl}
                />
              </label>
            </TableFiltersBar>

            {!collectorView ? <ChequeCalendarSection items={filteredCalendarItems} /> : null}

            <IncomingChequeSection rows={incomingRows} search={search} />
            {!collectorView ? (
              <OutgoingPoChequeSection
                rows={outgoingRows}
                search={search}
                canAct={canAct}
                companies={companies}
                companyFilter={companyFilter}
                onCompanyFilterChange={setCompanyFilter}
                selectedCompanyName={selectedCompanyName}
                shopName={shopName}
                onChequeAction={(row) =>
                  setChequeAction({
                    poId: row.poId,
                    poNumber: row.poNumber,
                    product: row.product,
                    distributorName: row.distributorName,
                    chequeNumber: row.chequeNumber,
                    chequeDate: row.sourceChequeDate || row.chequeDate,
                    bankAccountId: row.bankAccountId,
                    amount: row.amount,
                    bankLabel: row.bankLabel,
                  })
                }
              />
            ) : null}
          </div>
        </div>
      )}

      <PoChequeActionModal
        open={chequeAction != null}
        cheque={chequeAction}
        bankAccounts={bankAccounts}
        onClose={() => setChequeAction(null)}
        onSaved={() => {
          setChequeAction(null);
          load();
        }}
      />
    </div>
  );
}
