import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { getApiBase } from '../apiBase';
import { authFetch, getUsername, isAdmin, isManagerOrAdmin } from '../auth';
import { usePrinter } from '../printer/PrinterProvider';
import { useBagProducts } from './BagProductsContext';
import {
  LoadingSpinner,
  TableFiltersBar,
  TablePaginationBar,
  filterControl,
  filterLabel,
  filterLabelNarrow,
  inDateRange,
  mobileCardList,
  MobileRowCard,
  rowMatchesQuery,
  scrollTableWrap,
  stickyFirstTd,
  stickyFirstTh,
  stickyThead,
  useTablePagination,
  modalPanelClass,
  ModalBackdrop,
} from './tableToolbar';
import { getPaymentCheques, getPaymentCdmDeposits, getPaymentOnlineTransfers } from './paymentCheques';
import RowDetailModal, { detailRowAttrs } from './RowDetailModal';
import { downloadRequestsTablePdf, requestTypeLabel } from './requestsTablePdf';
import { useStockItemUnloadPriceEnabled } from '../stockItemUnloadPriceSettings';

const apiBase = getApiBase();

function money(n) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'LKR',
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function totalBags(row, brands) {
  return brands.reduce((s, b) => s + (Number(row[`${b.key}Bags`]) || 0), 0);
}

function bagLines(row, brands) {
  return brands.filter((b) => (Number(row[`${b.key}Bags`]) || 0) > 0)
    .map((b) => `${b.label} ${Number(row[`${b.key}Bags`])}`)
    .join(', ');
}

function isPendingRequest(row) {
  const s = String(row?.status ?? 'pending').trim().toLowerCase();
  return s !== 'approved' && s !== 'rejected';
}

function bankAccountOptionLabel(a) {
  const nick = String(a.nickName ?? '').trim() || 'Account';
  const detail = [a.bank, a.accountNumber].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  return detail ? `${nick} — ${detail}` : nick;
}

function bankAccountSnapLabel(snap, fallbackId = '') {
  if (snap && typeof snap === 'object') {
    const nick = String(snap.nickName ?? '').trim();
    const detail = [snap.bank, snap.accountNumber].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
    if (nick && detail) return `${nick} — ${detail}`;
    return nick || detail || fallbackId || '—';
  }
  return fallbackId || '—';
}

function paymentRequestSummary(row) {
  const parts = [];
  if (row?.outsideOpenHours) {
    const when = String(row.recordedTime || '').trim();
    const window =
      row.openHoursStart && row.openHoursEnd ? ` · open ${row.openHoursStart}–${row.openHoursEnd}` : '';
    parts.push(when ? `Marked ${when}${window}` : `Marked outside open hours${window}`);
  }
  const cdmDeposits = getPaymentCdmDeposits(row);
  const onlineTransfers = getPaymentOnlineTransfers(row);
  for (const d of cdmDeposits) {
    const bank = bankAccountSnapLabel(d.bankAccount, d.bankAccountId);
    parts.push(
      `CDM ${money(d.amount)}${d.cdmNumber ? ` · ${d.cdmNumber}` : ''}${d.cdmDate ? ` · ${d.cdmDate}` : ''}${bank !== '—' ? ` · ${bank}` : ''}`,
    );
  }
  for (const t of onlineTransfers) {
    const bank = bankAccountSnapLabel(t.bankAccount, t.bankAccountId);
    parts.push(
      `Online ${money(t.amount)}${t.reference ? ` · ${t.reference}` : ''}${t.transferDate ? ` · ${t.transferDate}` : ''}${bank !== '—' ? ` · ${bank}` : ''}`,
    );
  }
  const cheques = getPaymentCheques(row);
  if (cheques.length > 0) {
    parts.push(`${cheques.length} cheque${cheques.length === 1 ? '' : 's'}`);
  }
  const cash = Number(row.cashAmount) || 0;
  if (cash > 0) parts.push(`Cash ${money(cash)}`);
  return parts.join(' · ') || money(row.amount);
}

function normalizeRequestRow(row, kind) {
  return { ...row, requestKind: kind };
}

function paymentApprovalBreakdown(row) {
  const lines = [];
  const cash = Number(row.cashAmount) || 0;
  if (cash > 0) lines.push({ label: 'Cash', value: money(cash) });
  const cdmDeposits = getPaymentCdmDeposits(row);
  for (const d of cdmDeposits) {
    const bank = bankAccountSnapLabel(d.bankAccount, d.bankAccountId);
    lines.push({
      label: 'CDM deposit',
      value: `${money(d.amount)}${d.cdmNumber ? ` · #${d.cdmNumber}` : ''}${d.cdmDate ? ` · ${d.cdmDate}` : ''}${bank !== '—' ? ` · ${bank}` : ''}`,
    });
  }
  const onlineTransfers = getPaymentOnlineTransfers(row);
  for (const t of onlineTransfers) {
    const bank = bankAccountSnapLabel(t.bankAccount, t.bankAccountId);
    lines.push({
      label: 'Online transfer',
      value: `${money(t.amount)}${t.reference ? ` · ref ${t.reference}` : ''}${t.transferDate ? ` · ${t.transferDate}` : ''}${bank !== '—' ? ` · ${bank}` : ''}`,
    });
  }
  for (const c of getPaymentCheques(row)) {
    lines.push({
      label: 'Cheque',
      value: `${money(c.amount)}${c.chequeNumber ? ` · #${c.chequeNumber}` : ''}`,
    });
  }
  return lines;
}

function collectorHasPricedUnload(row) {
  return Boolean(String(row?.priceUpdatedAt ?? '').trim() || String(row?.priceUpdatedBy ?? '').trim());
}

function isVisiblePriceChangeRequest(row, stockItemUnloadPriceEnabled) {
  return Boolean(stockItemUnloadPriceEnabled) && Boolean(row?.priceChangeRequest);
}

function billingPriceSummary(row) {
  const changes = Array.isArray(row?.priceChanges) ? row.priceChanges : [];
  const invoice = String(row?.invoiceNumber || '').trim();
  const prices = changes
    .map((c) => `${c.label} ${money(c.unitPrice)} (unload ${money(c.unloadPrice)})`)
    .join(', ');
  return [invoice, prices].filter(Boolean).join(' · ') || '—';
}

function adminRequestTypeLabel(row, stockItemUnloadPriceEnabled) {
  if (row?.requestKind === 'payment') return requestTypeLabel(row);
  if (row?.requestKind === 'billing') return 'Billing price change';
  return requestTypeLabel({
    ...row,
    priceChangeRequest: isVisiblePriceChangeRequest(row, stockItemUnloadPriceEnabled),
  });
}

function emptyPriceForm(row, brands, { hideCollectorPrices = false } = {}) {
  const f = {};
  const hideStored = hideCollectorPrices && collectorHasPricedUnload(row);
  for (const b of brands) {
    const bags = Number(row[`${b.key}Bags`]) || 0;
    const stored = Number(row[`${b.key}UnitPrice`]);
    f[`${b.key}UnitPrice`] =
      !hideStored && bags > 0 && Number.isFinite(stored) && stored > 0 ? String(stored) : '';
  }
  return f;
}

function LastPricesPopup({ open, preview, brands, onApply, onClose }) {
  if (!open || !preview?.found) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true">
      <ModalBackdrop onClose={onClose} />
      <div className={`${modalPanelClass} w-full max-w-md`}>
        <h3 className="text-lg font-bold text-slate-900">Use last bill prices?</h3>
        <p className="mt-2 text-sm text-slate-600">
          From credit bill dated <span className="font-semibold text-slate-800">{preview.date}</span> for{' '}
          <span className="font-semibold text-slate-800">{preview.customerName}</span>.
        </p>
        <ul className="mt-3 space-y-1 text-sm text-slate-700">
          {brands.map((b) => {
            const p = preview[`${b.key}UnitPrice`];
            if (p == null || Number(p) <= 0) return null;
            return (
              <li key={b.key}>
                {b.label}: {money(p)} / bag
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Apply prices
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RequestsPage() {
  const { brands } = useBagProducts();
  const { requestAutoPrint } = usePrinter();
  const { enabled: stockItemUnloadPriceEnabled } = useStockItemUnloadPriceEnabled();
  const allowed = isManagerOrAdmin();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [tablePdfBusy, setTablePdfBusy] = useState(false);
  const [approveRow, setApproveRow] = useState(null);
  const [priceForm, setPriceForm] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [lastPreview, setLastPreview] = useState(null);
  const [lastPopupOpen, setLastPopupOpen] = useState(false);
  const [loadingLast, setLoadingLast] = useState(false);
  const [rejectingId, setRejectingId] = useState(null);
  const [detailRow, setDetailRow] = useState(null);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [approveCdmBanks, setApproveCdmBanks] = useState({});
  const [approveOnlineBanks, setApproveOnlineBanks] = useState({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const [unloadRes, paymentRes, billingRes, shopRes] = await Promise.all([
        authFetch(`${apiBase}/api/unload-requests?status=pending`),
        authFetch(`${apiBase}/api/payment-requests?status=pending`),
        authFetch(`${apiBase}/api/billing-price-requests?status=pending`),
        authFetch(`${apiBase}/api/shop`),
      ]);
      if ([unloadRes, paymentRes, billingRes, shopRes].some((res) => res.status === 401)) return;
      if (!unloadRes.ok) throw new Error('Failed to load requests');
      const unloadData = await unloadRes.json();
      const paymentData = paymentRes.ok ? await paymentRes.json() : [];
      const billingData = billingRes.ok ? await billingRes.json() : [];
      if (shopRes.ok) {
        const shopData = await shopRes.json();
        setBankAccounts(Array.isArray(shopData?.bankAccounts) ? shopData.bankAccounts : []);
      } else {
        setBankAccounts([]);
      }
      const combined = [
        ...(Array.isArray(unloadData) ? unloadData : []).map((r) => normalizeRequestRow(r, 'unload')),
        ...(Array.isArray(paymentData) ? paymentData : []).map((r) => normalizeRequestRow(r, 'payment')),
        ...(Array.isArray(billingData) ? billingData : []).map((r) => normalizeRequestRow(r, 'billing')),
      ].sort((a, b) =>
        String(b.createdAt || `${b.date}T12:00:00`).localeCompare(String(a.createdAt || `${a.date}T12:00:00`)),
      );
      setRows(combined);
    } catch (e) {
      setError(e.message || 'Could not load requests');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!stockItemUnloadPriceEnabled && (typeFilter === 'price_change' || typeFilter === 'billing_price')) {
      setTypeFilter('');
    }
  }, [stockItemUnloadPriceEnabled, typeFilter]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      const visiblePriceChange =
        r.requestKind === 'unload' && isVisiblePriceChangeRequest(r, stockItemUnloadPriceEnabled);
      if (r.requestKind === 'unload' && collectorHasPricedUnload(r) && !visiblePriceChange) {
        return false;
      }
      if (r.requestKind === 'payment' && r.outsideOpenHours && !isAdmin()) return false;
      if (typeFilter === 'outside_hours' && !(r.requestKind === 'payment' && r.outsideOpenHours)) return false;
      if (typeFilter === 'payment' && r.requestKind !== 'payment') return false;
      if (typeFilter === 'billing_price' && r.requestKind !== 'billing') return false;
      if (typeFilter === 'unload' && (r.requestKind !== 'unload' || visiblePriceChange)) return false;
      if (typeFilter === 'price_change' && !visiblePriceChange) return false;
      if (!inDateRange(r.date, dateFrom, dateTo)) return false;
      const fields = [
        r.date,
        r.customerName,
        r.note,
        r.billNumber,
        r.recordedBy,
        requestTypeLabel({ ...r, priceChangeRequest: visiblePriceChange }),
      ];
      if (r.requestKind === 'payment') {
        fields.push(paymentRequestSummary(r));
      } else if (r.requestKind === 'billing') {
        fields.push(r.invoiceNumber, r.enteredBy, billingPriceSummary(r));
      } else {
        fields.push(r.driverName, String(totalBags(r, brands)), bagLines(r, brands));
      }
      return rowMatchesQuery(search, fields);
    });
  }, [rows, search, brands, typeFilter, dateFrom, dateTo, stockItemUnloadPriceEnabled]);

  const pagination = useTablePagination(filtered.length, [search, typeFilter, dateFrom, dateTo]);
  const paged = useMemo(
    () => filtered.slice(pagination.offset, pagination.offset + pagination.pageSize),
    [filtered, pagination.offset, pagination.pageSize],
  );

  const openApprove = (row) => {
    setDetailRow(null);
    setSaveError(null);
    setApproveRow(row);
    if (row.requestKind === 'payment') {
      setPriceForm({});
      setLastPreview(null);
      setLastPopupOpen(false);
      setApproveCdmBanks(
        Object.fromEntries(getPaymentCdmDeposits(row).map((d) => [d.id, String(d.bankAccountId ?? '').trim()])),
      );
      setApproveOnlineBanks(
        Object.fromEntries(getPaymentOnlineTransfers(row).map((t) => [t.id, String(t.bankAccountId ?? '').trim()])),
      );
      return;
    }
    setPriceForm(
      emptyPriceForm(row, brands, {
        hideCollectorPrices:
          row.requestKind === 'billing'
            ? false
            : !isVisiblePriceChangeRequest(row, stockItemUnloadPriceEnabled),
      }),
    );
    setLastPreview(null);
    setLastPopupOpen(false);
  };

  const closeApprove = () => {
    setApproveRow(null);
    setPriceForm({});
    setSaveError(null);
    setLastPopupOpen(false);
    setLastPreview(null);
  };

  const fetchLastPrices = async () => {
    if (!approveRow?.customerId) return;
    setLoadingLast(true);
    setSaveError(null);
    try {
      const res = await authFetch(
        `${apiBase}/api/bills/last-unit-prices?customerId=${encodeURIComponent(approveRow.customerId)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) return;
      if (!res.ok) {
        setSaveError(data.error || 'Could not load last prices');
        return;
      }
      if (!data.found) {
        setSaveError('No previous bill found for this shop.');
        return;
      }
      setLastPreview(data);
      setLastPopupOpen(true);
    } catch {
      setSaveError('Could not load last prices');
    } finally {
      setLoadingLast(false);
    }
  };

  const applyLastPrices = () => {
    if (!lastPreview) return;
    const next = { ...priceForm };
    for (const b of brands) {
      const bags = Number(approveRow?.[`${b.key}Bags`]) || 0;
      if (bags <= 0) continue;
      const p = lastPreview[`${b.key}UnitPrice`];
      if (p != null && Number(p) > 0) {
        next[`${b.key}UnitPrice`] = String(p);
      }
    }
    setPriceForm(next);
    setLastPopupOpen(false);
  };

  const submitApprove = async (e) => {
    e.preventDefault();
    if (!approveRow?.id) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (approveRow.requestKind === 'payment') {
        const cdmDeposits = getPaymentCdmDeposits(approveRow);
        const onlineTransfers = getPaymentOnlineTransfers(approveRow);
        for (const d of cdmDeposits) {
          if (!String(approveCdmBanks[d.id] ?? '').trim()) {
            setSaveError(
              cdmDeposits.length > 1
                ? `Select a bank account for CDM ${d.cdmNumber ? `#${d.cdmNumber}` : 'deposit'}.`
                : 'Select a bank account for CDM deposit.',
            );
            setSaving(false);
            return;
          }
        }
        for (const t of onlineTransfers) {
          if (!String(approveOnlineBanks[t.id] ?? '').trim()) {
            setSaveError(
              onlineTransfers.length > 1
                ? `Select a bank account for online transfer${t.reference ? ` ${t.reference}` : ''}.`
                : 'Select a bank account for online transfer.',
            );
            setSaving(false);
            return;
          }
        }
        const res = await authFetch(
          `${apiBase}/api/payment-requests/${encodeURIComponent(approveRow.id)}/approve`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              approvedBy: getUsername(),
              cdmDeposits: cdmDeposits.map((d) => ({
                id: d.id,
                bankAccountId: String(approveCdmBanks[d.id] ?? '').trim(),
              })),
              onlineTransfers: onlineTransfers.map((t) => ({
                id: t.id,
                bankAccountId: String(approveOnlineBanks[t.id] ?? '').trim(),
              })),
              cdmBankAccountId: String(approveCdmBanks[cdmDeposits[0]?.id] ?? '').trim(),
              onlineTransferBankAccountId: String(approveOnlineBanks[onlineTransfers[0]?.id] ?? '').trim(),
            }),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) return;
        if (!res.ok) {
          setSaveError(data.error || 'Approval failed');
          return;
        }
        closeApprove();
        await load();
        if (data?.payment) requestAutoPrint('cashCollection', data.payment);
        else if (data?.id && data?.amount != null) requestAutoPrint('cashCollection', data);
        return;
      }
      if (approveRow.requestKind === 'billing') {
        const payload = { approvedBy: getUsername() };
        for (const b of brands) {
          const bags = Number(approveRow[`${b.key}Bags`]) || 0;
          if (bags <= 0) continue;
          payload[`${b.key}UnitPrice`] = priceForm[`${b.key}UnitPrice`];
        }
        const res = await authFetch(
          `${apiBase}/api/billing-price-requests/${encodeURIComponent(approveRow.id)}/approve`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          },
        );
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) return;
        if (!res.ok) {
          setSaveError(data.error || 'Approval failed');
          return;
        }
        closeApprove();
        await load();
        if (data?.bill) {
          requestAutoPrint('billGenerate', {
            ...data.bill,
            customerId: data.bill.customerId || approveRow?.customerId || '',
          });
        }
        return;
      }
      const payload = { enteredBy: getUsername() };
      for (const b of brands) {
        payload[`${b.key}UnitPrice`] = priceForm[`${b.key}UnitPrice`];
      }
      const res = await authFetch(`${apiBase}/api/unload-requests/${encodeURIComponent(approveRow.id)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) return;
      if (!res.ok) {
        setSaveError(data.error || 'Approval failed');
        return;
      }
      closeApprove();
      await load();
      if (data?.bill) {
        requestAutoPrint('billGenerate', {
          ...data.bill,
          customerId: data.bill.customerId || approveRow?.customerId || '',
        });
      }
    } catch {
      setSaveError('Network error');
    } finally {
      setSaving(false);
    }
  };

  const rejectRequest = async (row) => {
    if (!row?.id) return;
    setRejectingId(row.id);
    try {
      const url =
        row.requestKind === 'payment'
          ? `${apiBase}/api/payment-requests/${encodeURIComponent(row.id)}/reject`
          : row.requestKind === 'billing'
            ? `${apiBase}/api/billing-price-requests/${encodeURIComponent(row.id)}/reject`
            : `${apiBase}/api/unload-requests/${encodeURIComponent(row.id)}/reject`;
      const res = await authFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rejectedBy: getUsername() }),
      });
      if (res.status === 401) return;
      if (res.ok) await load();
    } finally {
      setRejectingId(null);
    }
  };

  if (!allowed) {
    return <Navigate to="/dashboard/analytics" replace />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Requests</h1>
        <p className="mt-1 text-sm text-slate-500">
          Driver unload submissions
          {stockItemUnloadPriceEnabled ? ', unload price changes, billing price changes,' : ''} and CDM / online transfer
          payments waiting for approval.
          {isAdmin()
            ? ' Collector payments marked outside open hours are listed here for you to accept.'
            : ''}
        </p>
      </div>

      {error ? (
        <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-100" role="alert">
          {error}
        </p>
      ) : null}

      <TableFiltersBar hint={loading ? 'Loading…' : `${filtered.length} pending request${filtered.length === 1 ? '' : 's'}`}>
        <label className={filterLabel}>
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Shop, driver, date…"
            className={filterControl}
          />
        </label>
        <label className={filterLabel}>
          Type
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={filterControl}>
            <option value="">All types</option>
            <option value="unload">Unload</option>
            {stockItemUnloadPriceEnabled ? (
              <option value="price_change">Unload price change</option>
            ) : null}
            {stockItemUnloadPriceEnabled ? (
              <option value="billing_price">Billing price change</option>
            ) : null}
            <option value="payment">Payment approval</option>
            {isAdmin() ? <option value="outside_hours">Outside open hours</option> : null}
          </select>
        </label>
        <label className={filterLabelNarrow}>
          From date
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className={filterControl}
          />
        </label>
        <label className={filterLabelNarrow}>
          To date
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className={filterControl}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setTablePdfBusy(true);
            try {
              downloadRequestsTablePdf({
                rows: filtered.map((r) =>
                  r.requestKind === 'payment'
                    ? r
                    : {
                        ...r,
                        priceChangeRequest: isVisiblePriceChangeRequest(r, stockItemUnloadPriceEnabled),
                      },
                ),
                brands,
                filters: { search, dateFrom, dateTo, typeFilter },
              });
            } catch {
              alert('Could not build the requests PDF.');
            } finally {
              setTablePdfBusy(false);
            }
          }}
          disabled={loading || !!error || tablePdfBusy || filtered.length === 0}
          className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:self-end"
        >
          {tablePdfBusy ? 'Preparing…' : 'Download PDF'}
        </button>
      </TableFiltersBar>

      {loading ? (
        <div className="flex justify-center py-16">
          <LoadingSpinner />
        </div>
      ) : (
        <div className="space-y-3">
          <div className={mobileCardList}>
            {filtered.length === 0 ? (
              <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-100">
                No pending requests.
              </p>
            ) : (
              paged.map((row) => (
                <MobileRowCard
                  key={`${row.requestKind}-${row.id}`}
                  title={row.customerName}
                  subtitle={
                    row.requestKind === 'payment'
                      ? `${row.date} · ${adminRequestTypeLabel(row, stockItemUnloadPriceEnabled)} · ${paymentRequestSummary(row)}`
                      : row.requestKind === 'billing'
                        ? `${row.date} · ${billingPriceSummary(row)}`
                        : `${row.date} · ${row.driverName || 'Driver'} · ${totalBags(row, brands)} bags`
                  }
                  onClick={() => setDetailRow(row)}
                  fields={[
                    {
                      label: 'Type',
                      value: adminRequestTypeLabel(row, stockItemUnloadPriceEnabled),
                    },
                    row.requestKind === 'payment'
                      ? { label: 'Amount', value: money(row.amount) }
                      : row.requestKind === 'billing'
                        ? { label: 'Price', value: billingPriceSummary(row) }
                        : { label: 'Bags', value: bagLines(row, brands) || '—' },
                  ]}
                  actions={
                    <>
                      <button
                        type="button"
                        onClick={() => openApprove(row)}
                        className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white"
                      >
                        Approve…
                      </button>
                      <button
                        type="button"
                        disabled={rejectingId === row.id}
                        onClick={() => rejectRequest(row)}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
                      >
                        Reject
                      </button>
                    </>
                  }
                />
              ))
            )}
          </div>

          <div className={`hidden sm:block ${scrollTableWrap}`}>
            <table className="w-full min-w-[720px] data-table border-separate border-spacing-0 text-left text-sm">
              <thead className={stickyThead}>
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className={`whitespace-nowrap px-4 py-3 ${stickyFirstTh}`}>Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Shop</th>
                  <th className="px-4 py-3">Details</th>
                  <th className="whitespace-nowrap px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                      No pending requests.
                    </td>
                  </tr>
                ) : (
                  paged.map((row) => (
                    <tr
                      key={`${row.requestKind}-${row.id}`}
                      {...detailRowAttrs(() => setDetailRow(row), 'hover:bg-slate-50/80')}
                      aria-label={`Request ${row.customerName || ''}`}
                    >
                      <td className={`whitespace-nowrap px-4 py-3 tabular-nums ${stickyFirstTd}`}>{row.date}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {adminRequestTypeLabel(row, stockItemUnloadPriceEnabled)}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.customerName}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.requestKind === 'payment'
                          ? paymentRequestSummary(row)
                          : row.requestKind === 'billing'
                            ? billingPriceSummary(row)
                            : `${row.driverName || '—'} · ${bagLines(row, brands) || '—'}`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div
                          className="flex justify-end gap-2"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openApprove(row)}
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Approve…
                          </button>
                          <button
                            type="button"
                            disabled={rejectingId === row.id}
                            onClick={() => rejectRequest(row)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {!loading && filtered.length > 0 ? (
            <TablePaginationBar
              page={pagination.page}
              totalPages={pagination.totalPages}
              pageSize={pagination.pageSize}
              totalCount={filtered.length}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          ) : null}
        </div>
      )}

      {approveRow ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal="true">
          <ModalBackdrop onClose={closeApprove} />
          <form onSubmit={submitApprove} className={`${modalPanelClass} max-h-[90dvh] w-full max-w-lg overflow-y-auto`}>
            {approveRow.requestKind === 'payment' ? (
              <>
                <h2 className="text-lg font-bold text-slate-900">Approve payment?</h2>
                <p className="mt-1 text-sm text-slate-500">
                  {approveRow.outsideOpenHours
                    ? 'This payment was marked outside collector open hours. Approving accepts it and credits the customer.'
                    : 'Review the payment evidence below. Approving will credit the customer and the selected bank account.'}
                </p>

                <dl className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-4 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Shop</dt>
                    <dd className="font-semibold text-slate-900">{approveRow.customerName}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Payment date</dt>
                    <dd className="font-semibold tabular-nums text-slate-900">{approveRow.date}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Receipt #</dt>
                    <dd className="font-mono font-semibold text-slate-900">{approveRow.billNumber || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Recorded by</dt>
                    <dd className="text-slate-800">{approveRow.recordedBy || '—'}</dd>
                  </div>
                  {approveRow.outsideOpenHours ? (
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-500">Marked at</dt>
                      <dd className="font-semibold tabular-nums text-amber-800">
                        {approveRow.recordedTime || '—'}
                        {approveRow.openHoursStart && approveRow.openHoursEnd
                          ? ` · open ${approveRow.openHoursStart}–${approveRow.openHoursEnd}`
                          : ''}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                <div className="mt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Payment breakdown</p>
                  <ul className="space-y-2 rounded-xl bg-emerald-50/80 p-3 ring-1 ring-emerald-100">
                    {paymentApprovalBreakdown(approveRow).map((line, i) => (
                      <li key={`${line.label}-${i}`} className="flex justify-between gap-3 text-sm">
                        <span className="text-slate-600">{line.label}</span>
                        <span className="text-right font-medium tabular-nums text-slate-900">{line.value}</span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-3 border-t border-emerald-200/80 pt-2 text-sm">
                      <span className="font-semibold text-emerald-900">Total</span>
                      <span className="font-bold tabular-nums text-emerald-900">{money(approveRow.amount)}</span>
                    </li>
                  </ul>
                </div>

                {getPaymentCdmDeposits(approveRow).map((d, index, list) => (
                  <div key={d.id || index} className="mt-3 rounded-xl bg-sky-50 px-3 py-2.5 text-sm ring-1 ring-sky-100">
                    <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                      {list.length > 1 ? `CDM deposit ${index + 1}` : 'CDM deposit'}
                    </p>
                    <p className="mt-1 font-semibold tabular-nums text-sky-950">{money(d.amount)}</p>
                    {d.cdmNumber ? <p className="mt-0.5 font-mono text-sky-950">{d.cdmNumber}</p> : null}
                    {d.cdmDate ? <p className="mt-0.5 text-xs text-sky-800">Deposit date {d.cdmDate}</p> : null}
                    <label className="mt-2 block text-xs font-medium text-sky-800">
                      Credit to bank account <span className="text-rose-600">*</span>
                      <select
                        required
                        value={approveCdmBanks[d.id] || ''}
                        onChange={(e) =>
                          setApproveCdmBanks((prev) => ({ ...prev, [d.id]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 ring-1 ring-sky-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/35"
                        disabled={bankAccounts.length === 0}
                      >
                        <option value="">
                          {bankAccounts.length === 0 ? 'No accounts — add under Shop' : 'Select account…'}
                        </option>
                        {bankAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {bankAccountOptionLabel(a)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ))}
                {getPaymentOnlineTransfers(approveRow).map((t, index, list) => (
                  <div key={t.id || index} className="mt-3 rounded-xl bg-teal-50 px-3 py-2.5 text-sm ring-1 ring-teal-100">
                    <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
                      {list.length > 1 ? `Online transfer ${index + 1}` : 'Online transfer'}
                    </p>
                    <p className="mt-1 font-semibold tabular-nums text-teal-950">{money(t.amount)}</p>
                    {t.reference ? <p className="mt-0.5 font-mono text-teal-950">{t.reference}</p> : null}
                    {t.transferDate ? <p className="mt-0.5 text-xs text-teal-800">Transfer date {t.transferDate}</p> : null}
                    <label className="mt-2 block text-xs font-medium text-teal-800">
                      Credit to bank account <span className="text-rose-600">*</span>
                      <select
                        required
                        value={approveOnlineBanks[t.id] || ''}
                        onChange={(e) =>
                          setApproveOnlineBanks((prev) => ({ ...prev, [t.id]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-slate-900 ring-1 ring-teal-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/35"
                        disabled={bankAccounts.length === 0}
                      >
                        <option value="">
                          {bankAccounts.length === 0 ? 'No accounts — add under Shop' : 'Select account…'}
                        </option>
                        {bankAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {bankAccountOptionLabel(a)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ))}
                {approveRow.note ? (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-100">
                    <span className="font-medium text-slate-500">Note: </span>
                    {approveRow.note}
                  </p>
                ) : null}
              </>
            ) : (
              <>
            <h2 className="text-lg font-bold text-slate-900">
              {approveRow.requestKind === 'billing'
                ? 'Approve billing price change'
                : isVisiblePriceChangeRequest(approveRow, stockItemUnloadPriceEnabled)
                  ? 'Approve unload price change'
                  : 'Approve unload request'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {approveRow.requestKind === 'billing'
                ? 'The per-bag price differs from the stock-load unloading price. Approving creates the credit bill.'
                : isVisiblePriceChangeRequest(approveRow, stockItemUnloadPriceEnabled)
                  ? 'Review the collector’s unit prices, then create the credit bill.'
                  : 'Creates a credit bill with the driver’s date and bag counts.'}
            </p>

            <dl className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Shop</dt>
                <dd className="font-semibold text-slate-900">{approveRow.customerName}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Date</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{approveRow.date}</dd>
              </div>
              {approveRow.requestKind === 'billing' ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Invoice</dt>
                  <dd className="font-semibold text-slate-900">{approveRow.invoiceNumber || '—'}</dd>
                </div>
              ) : (
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Driver</dt>
                <dd className="text-slate-800">{approveRow.driverName || '—'}</dd>
              </div>
              )}
              <div>
                <dt className="text-slate-500">Bags</dt>
                <dd className="mt-1 text-slate-800">{bagLines(approveRow, brands)}</dd>
              </div>
            </dl>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fetchLastPrices}
                disabled={loadingLast}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
              >
                {loadingLast ? 'Loading…' : 'Load last prices for this shop'}
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Unit price (LKR / bag)</p>
              {brands.map((b) => {
                const bags = Number(approveRow[`${b.key}Bags`]) || 0;
                if (bags <= 0) return null;
                const unloadPrice = Number(approveRow.stockUnloadPrices?.[`${b.key}UnitPrice`]);
                const showUnload =
                  approveRow.requestKind === 'billing' && Number.isFinite(unloadPrice) && unloadPrice > 0;
                return (
                  <label key={b.key} className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-medium text-slate-800">
                      {b.label} <span className="text-slate-400">({bags} bags)</span>
                      {showUnload ? (
                        <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                          Unload price {money(unloadPrice)} / bag
                        </span>
                      ) : null}
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      required
                      value={priceForm[`${b.key}UnitPrice`] ?? ''}
                      onChange={(e) => setPriceForm((f) => ({ ...f, [`${b.key}UnitPrice`]: e.target.value }))}
                      className="w-32 rounded-lg border border-slate-200 px-2 py-2 text-sm tabular-nums"
                    />
                  </label>
                );
              })}
            </div>
              </>
            )}

            {saveError ? (
              <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-100" role="alert">
                {saveError}
              </p>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeApprove}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving
                  ? 'Approving…'
                  : approveRow.requestKind === 'payment'
                    ? 'Approve payment'
                    : 'Approve & create bill'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <LastPricesPopup
        open={lastPopupOpen}
        preview={lastPreview}
        brands={brands}
        onApply={applyLastPrices}
        onClose={() => setLastPopupOpen(false)}
      />

      <RowDetailModal
        open={!!detailRow}
        row={detailRow}
        variant={detailRow?.requestKind === 'payment' ? 'payment' : 'unloadRequest'}
        onClose={() => setDetailRow(null)}
        actions={
          detailRow?.id &&
          (detailRow.requestKind === 'payment' ||
            (detailRow.requestKind !== 'payment' && isPendingRequest(detailRow))) ? (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => openApprove(detailRow)}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 sm:flex-1"
              >
                Approve…
              </button>
              <button
                type="button"
                disabled={rejectingId === detailRow.id}
                onClick={() => {
                  rejectRequest(detailRow);
                  setDetailRow(null);
                }}
                className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:flex-1"
              >
                {rejectingId === detailRow.id ? 'Rejecting…' : 'Reject'}
              </button>
            </div>
          ) : null
        }
      />
    </div>
  );
}
