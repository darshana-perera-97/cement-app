const fs = require('fs').promises;
const path = require('path');
const { toNonNegMoney } = require('./customersStore');

const EXPENSES_FILE = path.join(__dirname, '..', 'data', 'expenses.json');

const PAYMENT_METHODS = ['cash', 'bank_transfer', 'credit', 'cheque'];
const SETTLEMENT_METHODS = ['cash', 'bank_transfer', 'cheque'];

function normalizeYmd(value) {
  const d = String(value ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}

function todayYmd() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function readExpensesRaw() {
  try {
    const raw = await fs.readFile(EXPENSES_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

async function writeExpenses(records) {
  await fs.mkdir(path.dirname(EXPENSES_FILE), { recursive: true });
  await fs.writeFile(EXPENSES_FILE, JSON.stringify(records, null, 2), 'utf8');
}

function normalizeExpense(row) {
  const paymentMethod = String(row.paymentMethod ?? '').trim();
  const statusRaw = String(row.status ?? '').trim();
  const status = statusRaw === 'credit' || statusRaw === 'settled' || statusRaw === 'paid' ? statusRaw : 'paid';
  const entry = {
    id: String(row.id ?? '').trim(),
    date: normalizeYmd(row.date),
    description: String(row.description ?? '').trim(),
    amount: toNonNegMoney(row.amount),
    paymentMethod: PAYMENT_METHODS.includes(paymentMethod) ? paymentMethod : 'cash',
    status,
    recordedBy: String(row.recordedBy ?? '').trim(),
    createdAt: String(row.createdAt ?? '').trim() || new Date().toISOString(),
  };
  const staffUserId = String(row.staffUserId ?? '').trim();
  const staffName = String(row.staffName ?? '').trim();
  const lorryId = String(row.lorryId ?? '').trim();
  const vehicleNumber = String(row.vehicleNumber ?? '').trim();
  const cashBookEntryId = String(row.cashBookEntryId ?? '').trim();
  if (staffUserId) entry.staffUserId = staffUserId;
  if (staffName) entry.staffName = staffName;
  if (lorryId) entry.lorryId = lorryId;
  if (vehicleNumber) entry.vehicleNumber = vehicleNumber;
  if (cashBookEntryId) entry.cashBookEntryId = cashBookEntryId;
  const bankAccountIds = Array.isArray(row.bankAccountIds)
    ? [...new Set(row.bankAccountIds.map((id) => String(id ?? '').trim()).filter(Boolean))]
    : [];
  if (bankAccountIds.length > 0) entry.bankAccountIds = bankAccountIds;
  if (Array.isArray(row.bankAccounts) && row.bankAccounts.length > 0) {
    entry.bankAccounts = row.bankAccounts;
  }
  const chequeNumber = String(row.chequeNumber ?? '').trim();
  const chequeDate = normalizeYmd(row.chequeDate);
  if (chequeNumber) entry.chequeNumber = chequeNumber;
  if (chequeDate) entry.chequeDate = chequeDate;
  if (row.settlement && typeof row.settlement === 'object') {
    const settlementMethod = String(row.settlement.paymentMethod ?? '').trim();
    entry.settlement = {
      date: normalizeYmd(row.settlement.date),
      paymentMethod: SETTLEMENT_METHODS.includes(settlementMethod) ? settlementMethod : 'cash',
      settledBy: String(row.settlement.settledBy ?? '').trim(),
      settledAt: String(row.settlement.settledAt ?? '').trim(),
    };
    const settledCashBookId = String(row.settlement.cashBookEntryId ?? '').trim();
    if (settledCashBookId) entry.settlement.cashBookEntryId = settledCashBookId;
    const settledBanks = Array.isArray(row.settlement.bankAccountIds)
      ? row.settlement.bankAccountIds.map((id) => String(id ?? '').trim()).filter(Boolean)
      : [];
    if (settledBanks.length > 0) entry.settlement.bankAccountIds = settledBanks;
    if (Array.isArray(row.settlement.bankAccounts) && row.settlement.bankAccounts.length > 0) {
      entry.settlement.bankAccounts = row.settlement.bankAccounts;
    }
    const settledCheque = String(row.settlement.chequeNumber ?? '').trim();
    const settledChequeDate = normalizeYmd(row.settlement.chequeDate);
    if (settledCheque) entry.settlement.chequeNumber = settledCheque;
    if (settledChequeDate) entry.settlement.chequeDate = settledChequeDate;
  }
  return entry;
}

async function readExpenses() {
  const rows = await readExpensesRaw();
  return rows.map(normalizeExpense).filter((r) => r.id && r.date && r.amount > 0);
}

function assignPayee(body, { staffById, lorryById }) {
  const staffUserId = String(body.staffUserId ?? '').trim();
  const lorryId = String(body.lorryId ?? '').trim();
  if (staffUserId && lorryId) return { error: 'Choose either a person or a lorry' };
  const payload = {};
  if (staffUserId) {
    const staff = staffById?.get(staffUserId);
    if (!staff) return { error: 'Selected person was not found' };
    payload.staffUserId = staffUserId;
    payload.staffName = String(staff.name || '').trim() || staffUserId;
  }
  if (lorryId) {
    const lorry = lorryById?.get(lorryId);
    if (!lorry) return { error: 'Selected lorry was not found' };
    payload.lorryId = lorryId;
    payload.vehicleNumber = String(lorry.number || '').trim();
  }
  return { payload };
}

function validateExpenseCreate(body, lookups) {
  const recordedBy = String(body.recordedBy ?? '').trim();
  if (!recordedBy) return { error: 'Sign in to record an expense' };
  const description = String(body.description ?? '').trim();
  const amount = toNonNegMoney(body.amount);
  if (amount <= 0) return { error: 'Amount must be greater than 0' };
  const paymentMethod = String(body.paymentMethod ?? '').trim();
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    return { error: 'Select cash, bank transfer, credit, or cheque' };
  }
  const payee = assignPayee(body, lookups);
  if (payee.error) return { error: payee.error };
  if (paymentMethod === 'credit' && !payee.payload.staffUserId && !payee.payload.lorryId) {
    return { error: 'Credit expenses must be assigned to a profile' };
  }
  let date = normalizeYmd(body.date);
  if (!date) date = todayYmd();
  return {
    payload: {
      date,
      description,
      amount,
      paymentMethod,
      status: paymentMethod === 'credit' ? 'credit' : 'paid',
      recordedBy,
      ...payee.payload,
    },
  };
}

function validateExpenseSettlement(body) {
  const settledBy = String(body.settledBy ?? body.recordedBy ?? '').trim();
  if (!settledBy) return { error: 'Sign in to settle this expense' };
  const paymentMethod = String(body.paymentMethod ?? '').trim();
  if (!SETTLEMENT_METHODS.includes(paymentMethod)) {
    return { error: 'Settle with cash, bank transfer, or cheque' };
  }
  let date = normalizeYmd(body.date);
  if (!date) date = todayYmd();
  return { payload: { date, paymentMethod, settledBy } };
}

module.exports = {
  EXPENSES_FILE,
  PAYMENT_METHODS,
  SETTLEMENT_METHODS,
  readExpenses,
  writeExpenses,
  normalizeExpense,
  validateExpenseCreate,
  validateExpenseSettlement,
};
