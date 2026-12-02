import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiBase } from '../apiBase';
import { authFetch, getUsername } from '../auth';
import { CASH_BOOK_CATEGORY_LABELS } from './cashBookCategories';
import {
  LoadingSpinner,
  ModalBackdrop,
  TableFiltersBar,
  TablePaginationBar,
  filterControl,
  filterLabel,
  mobileCardList,
  MobileRowCard,
  modalPanelClassMd,
  rowMatchesQuery,
  scrollTableWrap,
  stickyFirstTd,
  stickyFirstTh,
  stickyThead,
  useTablePagination,
} from './tableToolbar';

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'credit', label: 'Credit' },
  { value: 'cheque', label: 'Cheque' },
];

const METHOD_LABELS = Object.fromEntries(PAYMENT_METHODS.map((m) => [m.value, m.label]));

const PERSON_COMMON_EXPENSES = ['Salary payment', 'Other expense'];
const LORRY_COMMON_EXPENSES = ['Fuel cost', 'Maintenance'];
const PROFILE_EXPENSE_CATEGORIES = new Set(['salary', 'fuel', 'maintenance', 'other']);

function lorryNumberKey(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const fieldClass =
  'mt-1 w-full rounded-xl border-0 bg-slate-100 px-3 py-2.5 text-sm ring-1 ring-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/35';

function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function money(n) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'LKR',
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function formatDisplayDate(ymd) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function bankAccountOptionLabel(a) {
  const nick = String(a.nickName ?? '').trim() || 'Account';
  const detail = [a.bank, a.accountNumber].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');
  return detail ? `${nick} — ${detail}` : nick;
}

function payeeLabel(row) {
  return String(row.staffName || row.vehicleNumber || '').trim() || '—';
}

function statusLabel(row) {
  if (row.status === 'credit') return 'Credit';
  if (row.status === 'settled') {
    const method = METHOD_LABELS[row.settlement?.paymentMethod] || 'Paid';
    return `Settled · ${method}`;
  }
  return 'Paid';
}

function methodLabel(row) {
  return METHOD_LABELS[row.paymentMethod] || row.paymentMethod || '—';
}

const emptyForm = () => ({
  date: todayYmdLocal(),
  description: '',
  amount: '',
  payee: '',
  paymentMethod: 'cash',
  bankAccountId: '',
  chequeNumber: '',
  chequeDate: todayYmdLocal(),
});

export default function ExpensesPage() {
  const apiRoot = getApiBase() || '';
  const [rows, setRows] = useState([]);
  const [staff, setStaff] = useState([]);
  const [lorries, setLorries] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [cashBook, setCashBook] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [expRes, staffRes, lorryRes, shopRes, bookRes] = await Promise.all([
        authFetch(`${apiRoot}/api/expenses`),
        authFetch(`${apiRoot}/api/staff`),
        authFetch(`${apiRoot}/api/lorries`),
        authFetch(`${apiRoot}/api/shop`),
        authFetch(`${apiRoot}/api/cash-book-entries`),
      ]);
      if (!expRes.ok) throw new Error('Failed to load expenses');
      const [expData, staffData, lorryData, shopData, bookData] = await Promise.all([
        expRes.json(),
        staffRes.ok ? staffRes.json() : [],
        lorryRes.ok ? lorryRes.json() : [],
        shopRes.ok ? shopRes.json() : {},
        bookRes.ok ? bookRes.json() : [],
      ]);
      setRows(Array.isArray(expData) ? expData : []);
      setStaff(Array.isArray(staffData) ? staffData : []);
      setLorries(Array.isArray(lorryData) ? lorryData : []);
      setBankAccounts(Array.isArray(shopData.bankAccounts) ? shopData.bankAccounts : []);
      setCashBook(Array.isArray(bookData) ? bookData.filter((entry) => entry && !entry.cancelled) : []);
    } catch (e) {
      setError(e.message || 'Could not load expenses');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [apiRoot]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredRows = useMemo(
    () =>
      rows.filter((r) =>
        rowMatchesQuery(search, [
          r.description,
          r.staffName,
          r.vehicleNumber,
          methodLabel(r),
          statusLabel(r),
          r.date,
          r.amount,
          r.chequeNumber,
        ]),
      ),
    [rows, search],
  );
  const pagination = useTablePagination(filteredRows.length, [search]);
  const pagedRows = useMemo(
    () => filteredRows.slice(pagination.offset, pagination.offset + pagination.pageSize),
    [filteredRows, pagination.offset, pagination.pageSize],
  );

  const paysFromBank = form.paymentMethod === 'bank_transfer' || form.paymentMethod === 'cheque';
  const [payeeKind, payeeId] = String(form.payee || '').split(':');
  const commonExpenses =
    payeeKind === 'person' ? PERSON_COMMON_EXPENSES : payeeKind === 'lorry' ? LORRY_COMMON_EXPENSES : [];
  const profileExpenses = useMemo(() => {
    if (!payeeId) return [];
    const lorry = payeeKind === 'lorry' ? lorries.find((item) => item.id === payeeId) : null;
    const number = lorryNumberKey(lorry?.number);
    const fromBook = cashBook
      .filter((entry) => {
        if (!PROFILE_EXPENSE_CATEGORIES.has(entry.category)) return false;
        if (payeeKind === 'person') return entry.staffUserId === payeeId;
        if (payeeKind !== 'lorry') return false;
        if (entry.lorryId === payeeId) return true;
        return !entry.lorryId && number && lorryNumberKey(entry.vehicleNumber) === number;
      })
      .map((entry) => ({
        id: entry.id,
        description: entry.description || CASH_BOOK_CATEGORY_LABELS[entry.category] || 'Expense',
        date: entry.date,
        detail: CASH_BOOK_CATEGORY_LABELS[entry.category] || entry.category,
        amount: entry.amount,
      }));
    const bookIds = new Set(fromBook.map((entry) => entry.id));
    const fromLedger = rows
      .filter((row) => {
        if (row.cashBookEntryId && bookIds.has(row.cashBookEntryId)) return false;
        if (payeeKind === 'person') return row.staffUserId === payeeId;
        if (payeeKind === 'lorry') return row.lorryId === payeeId;
        return false;
      })
      .map((row) => ({
        id: row.id,
        description: row.description || '—',
        date: row.date,
        detail: `${methodLabel(row)} · ${statusLabel(row)}`,
        amount: row.amount,
      }));
    return [...fromLedger, ...fromBook].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [payeeKind, payeeId, lorries, cashBook, rows]);

  const openCreate = () => {
    setForm(emptyForm());
    setStep(1);
    setSaveError(null);
    setOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setOpen(false);
    setStep(1);
    setSaveError(null);
  };

  const goNext = (e) => {
    e.preventDefault();
    setSaveError(null);
    if (step === 1) {
      if (!form.date || !(Number(form.amount) > 0)) {
        setSaveError('Enter a date and an amount greater than 0.');
        return;
      }
      setStep(2);
      return;
    }
    setStep(3);
  };

  const goBack = () => {
    setSaveError(null);
    setStep((current) => Math.max(1, current - 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const recordedBy = getUsername().trim();
    if (!recordedBy) {
      setSaveError('Sign in to record an expense.');
      return;
    }
    if (form.paymentMethod === 'credit' && !form.payee) {
      setSaveError('Credit expenses must be assigned to a profile.');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const [kind, id] = form.payee.split(':');
      const body = {
        date: form.date,
        description: form.description.trim(),
        amount: form.amount,
        paymentMethod: form.paymentMethod,
        recordedBy,
        staffUserId: kind === 'person' ? id : '',
        lorryId: kind === 'lorry' ? id : '',
      };
      if (paysFromBank) {
        body.bankAccountIds = form.bankAccountId ? [form.bankAccountId] : [];
        body.chequeNumber = form.chequeNumber.trim();
        body.chequeDate = form.chequeDate;
      }
      const res = await authFetch(`${apiRoot}/api/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data.error || 'Could not save');
        return;
      }
      setOpen(false);
      await load();
    } catch {
      setSaveError('Could not reach the server');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <p className="text-sm text-slate-500">
          Record company expenses paid by cash, bank transfer, cheque, or credit. Credit stays open until it is
          settled on the profile it is assigned to.
        </p>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex w-full shrink-0 items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-700 sm:w-auto"
        >
          Add expense
        </button>
      </div>

      <TableFiltersBar
        hint={
          rows.length > 0
            ? `Showing ${filteredRows.length} of ${rows.length} expense${rows.length === 1 ? '' : 's'}`
            : null
        }
      >
        <label className={filterLabel}>
          Search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Description, person, method…"
            className={filterControl}
          />
        </label>
      </TableFiltersBar>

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
        <div className="space-y-3">
          <div className={mobileCardList}>
            {filteredRows.length === 0 ? (
              <p className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-slate-500 ring-1 ring-slate-100">
                {rows.length === 0 ? 'No expenses yet. Add one with the button above.' : 'No matches.'}
              </p>
            ) : (
              pagedRows.map((r) => (
                <MobileRowCard
                  key={r.id}
                  title={r.description || '—'}
                  subtitle={payeeLabel(r)}
                  fields={[
                    { label: 'Date', value: formatDisplayDate(r.date) },
                    { label: 'Method', value: methodLabel(r) },
                    { label: 'Status', value: statusLabel(r) },
                    { label: 'Amount', value: money(r.amount) },
                  ]}
                />
              ))
            )}
          </div>
          <div className={`hidden sm:block ${scrollTableWrap}`}>
            <table className="w-full min-w-[760px] data-table border-separate border-spacing-0 text-left text-sm">
              <thead className={stickyThead}>
                <tr className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  <th className={`py-3 pl-4 pr-3 ${stickyFirstTh}`}>Description</th>
                  <th className="py-3 pr-3">Date</th>
                  <th className="py-3 pr-3">Paid to</th>
                  <th className="py-3 pr-3">Method</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      {rows.length === 0 ? 'No expenses yet. Add one with the button above.' : 'No matches.'}
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((r) => (
                    <tr key={r.id} className="text-slate-700">
                      <td className={`py-3.5 pl-4 pr-3 font-semibold text-slate-900 ${stickyFirstTd}`}>
                        {r.description || '—'}
                      </td>
                      <td className="py-3.5 pr-3 whitespace-nowrap">{formatDisplayDate(r.date)}</td>
                      <td className="py-3.5 pr-3">{payeeLabel(r)}</td>
                      <td className="py-3.5 pr-3">{methodLabel(r)}</td>
                      <td className="py-3.5 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${
                            r.status === 'credit'
                              ? 'bg-amber-50 text-amber-800 ring-amber-100'
                              : r.status === 'settled'
                                ? 'bg-emerald-50 text-emerald-800 ring-emerald-100'
                                : 'bg-slate-100 text-slate-700 ring-slate-200'
                          }`}
                        >
                          {statusLabel(r)}
                        </span>
                      </td>
                      <td className="py-3.5 pr-4 text-right font-semibold tabular-nums text-slate-900">
                        {money(r.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {rows.length > 0 ? (
            <TablePaginationBar
              page={pagination.page}
              totalPages={pagination.totalPages}
              pageSize={pagination.pageSize}
              totalCount={filteredRows.length}
              onPageChange={pagination.setPage}
              onPageSizeChange={pagination.setPageSize}
            />
          ) : null}
        </div>
      )}

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <ModalBackdrop onClose={closeModal} />
          <div className={modalPanelClassMd}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="expense-modal-title" className="text-lg font-bold text-slate-900">
                  {step === 1 ? 'Expense details' : step === 2 ? 'Description' : 'How it is paid'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {step === 1
                    ? 'Enter the date and amount.'
                    : step === 2
                      ? 'A description is optional. Choose a profile to see the usual expenses for a person or a lorry.'
                      : 'Cash leaves the cashier. Bank transfer and cheque leave the selected account. Credit is settled later on the profile.'}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-100">
                Step {step} of 3
              </span>
            </div>
            <ol className="mt-4 grid grid-cols-3 gap-1.5" aria-label="Add expense steps">
              {['Details', 'Description', 'Payment'].map((label, index) => {
                const number = index + 1;
                const active = step === number;
                const done = step > number;
                return (
                  <li
                    key={label}
                    className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : done
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {number}. {label}
                  </li>
                );
              })}
            </ol>
            <form className="mt-5 space-y-4" onSubmit={step < 3 ? goNext : handleSubmit}>
              {saveError ? (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-100">{saveError}</p>
              ) : null}
              {step === 1 ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-slate-600">
                      Date
                      <input
                        type="date"
                        required
                        value={form.date}
                        onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                        className={fieldClass}
                        disabled={saving}
                      />
                    </label>
                    <label className="block text-sm font-medium text-slate-600">
                      Amount (LKR)
                      <input
                        type="number"
                        required
                        min="0.01"
                        step="0.01"
                        value={form.amount}
                        onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                        className={`${fieldClass} tabular-nums`}
                        placeholder="0.00"
                        disabled={saving}
                      />
                    </label>
                  </div>
                </>
              ) : null}
              {step === 2 ? (
                <>
                  <label className="block text-sm font-medium text-slate-600">
                    Profile
                  <select
                    value={form.payee}
                    onChange={(e) => setForm((f) => ({ ...f, payee: e.target.value }))}
                    className={fieldClass}
                    disabled={saving}
                  >
                    <option value="">No profile</option>
                    {staff.length > 0 ? (
                      <optgroup label="People">
                        {staff.map((p) => (
                          <option key={p.id} value={`person:${p.id}`}>
                            {p.name}
                            {p.role ? ` · ${p.role}` : ''}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                    {lorries.length > 0 ? (
                      <optgroup label="Lorries">
                        {lorries.map((l) => (
                          <option key={l.id} value={`lorry:${l.id}`}>
                            {l.number}
                          </option>
                        ))}
                      </optgroup>
                    ) : null}
                  </select>
                    <span className="mt-1 block text-xs font-normal text-slate-500">
                      Leave this blank unless the expense is paid on credit.
                    </span>
                  </label>
                  {form.payee ? (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200">
                        <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Common expenses
                        </p>
                        <ul className="divide-y divide-slate-200">
                          {commonExpenses.map((label) => {
                            const selected = form.description.trim() === label;
                            return (
                              <li key={label}>
                                <button
                                  type="button"
                                  className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm ${
                                    selected ? 'bg-indigo-50 font-semibold text-indigo-800' : 'text-slate-800 hover:bg-white'
                                  }`}
                                  onClick={() => setForm((current) => ({ ...current, description: label }))}
                                  disabled={saving}
                                >
                                  {label}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                      {profileExpenses.length > 0 ? (
                        <div className="rounded-xl bg-slate-50 ring-1 ring-slate-200">
                          <div className="flex items-center justify-between gap-2 px-3 py-2">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Already recorded
                            </p>
                            <p className="text-xs font-semibold tabular-nums text-slate-700">{profileExpenses.length}</p>
                          </div>
                          <ul className="max-h-48 divide-y divide-slate-200 overflow-y-auto">
                            {profileExpenses.map((entry) => (
                              <li key={entry.id} className="flex items-start justify-between gap-3 px-3 py-2">
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-medium text-slate-900">{entry.description}</p>
                                  <p className="text-xs text-slate-500">
                                    {formatDisplayDate(entry.date)} · {entry.detail}
                                  </p>
                                </div>
                                <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
                                  {money(entry.amount)}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Select a profile to see its common expenses.</p>
                  )}
                  <label className="block text-sm font-medium text-slate-600">
                    Description <span className="font-normal text-slate-400">(optional)</span>
                    <textarea
                      rows={3}
                      value={form.description}
                      onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                      className={fieldClass}
                      placeholder="What was this expense for?"
                      disabled={saving}
                    />
                  </label>
                </>
              ) : null}
              {step === 3 ? (
                <>
                  <label className="block text-sm font-medium text-slate-600">
                    Pay with
                    <select
                      required
                      value={form.paymentMethod}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          paymentMethod: e.target.value,
                          bankAccountId:
                            e.target.value === 'cash' || e.target.value === 'credit' ? '' : f.bankAccountId,
                        }))
                      }
                      className={fieldClass}
                      disabled={saving}
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {form.paymentMethod === 'credit' && !form.payee ? (
                    <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-100">
                      Credit needs a profile. Go back and assign a person or lorry before saving.
                    </p>
                  ) : null}
                  {paysFromBank ? (
                    <>
                      <label className="block text-sm font-medium text-slate-600">
                        Bank account
                        {bankAccounts.length === 0 ? (
                          <p className="mt-2 text-sm font-normal text-slate-500">
                            No bank accounts yet.{' '}
                            <Link to="/dashboard/shop" className="font-semibold text-indigo-700 hover:text-indigo-900">
                              Add accounts in Shop
                            </Link>
                            .
                          </p>
                        ) : (
                          <select
                            required
                            value={form.bankAccountId}
                            onChange={(e) => setForm((f) => ({ ...f, bankAccountId: e.target.value }))}
                            className={fieldClass}
                            disabled={saving}
                          >
                            <option value="">Select account…</option>
                            {bankAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {bankAccountOptionLabel(a)}
                              </option>
                            ))}
                          </select>
                        )}
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm font-medium text-slate-600">
                          {form.paymentMethod === 'cheque' ? 'Cheque number' : 'Reference'}
                          <input
                            type="text"
                            required={form.paymentMethod === 'cheque'}
                            value={form.chequeNumber}
                            onChange={(e) => setForm((f) => ({ ...f, chequeNumber: e.target.value }))}
                            className={fieldClass}
                            placeholder={form.paymentMethod === 'cheque' ? 'e.g. 001234' : 'Transfer reference'}
                            disabled={saving}
                          />
                        </label>
                        <label className="block text-sm font-medium text-slate-600">
                          {form.paymentMethod === 'cheque' ? 'Cheque date' : 'Transfer date'}
                          <input
                            type="date"
                            required
                            value={form.chequeDate}
                            onChange={(e) => setForm((f) => ({ ...f, chequeDate: e.target.value }))}
                            className={fieldClass}
                            disabled={saving}
                          />
                        </label>
                      </div>
                    </>
                  ) : null}
                </>
              ) : null}
              <div className="flex justify-between gap-2 pt-2">
                {step === 1 ? (
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                    disabled={saving}
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={goBack}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
                    disabled={saving}
                  >
                    Back
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || (step === 3 && paysFromBank && bankAccounts.length === 0)}
                  className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-indigo-700 disabled:opacity-60"
                >
                  {step < 3 ? 'Next' : saving ? 'Saving…' : 'Save expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
