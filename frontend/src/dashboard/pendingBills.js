import { getPaymentCheques, cdmPortion, onlineTransferPortion } from './paymentCheques';

function isPaymentCreditActive(p) {
  if (p?.cancelled) return false;
  if (!p?.requiresApproval) return true;
  const s = String(p.approvalStatus ?? 'pending').trim().toLowerCase();
  return s === 'approved';
}

/** Default settlement window when a customer has no overdueDays override. */
export const DEFAULT_OVERDUE_DAYS = 14;

function normalizeCustomerName(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function toNonNegMoney(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.round(v * 100) / 100;
}

function sumPromotionAmountForBill(promotions, billId, type) {
  const id = String(billId ?? '').trim();
  if (!id) return 0;
  let sum = 0;
  for (const row of Array.isArray(promotions) ? promotions : []) {
    if (String(row?.type ?? '').trim() !== type) continue;
    if (String(row.billId ?? '').trim() !== id) continue;
    sum += toNonNegMoney(row.discountAmount);
  }
  return Math.round(sum * 100) / 100;
}

/** System rule cashback applied to one invoice (`rule_cashback`). */
function sumRuleCashbackForBill(promotions, billId) {
  return sumPromotionAmountForBill(promotions, billId, 'rule_cashback');
}

/** Invoice discounts applied to one selected invoice (`invoice_discount`). */
export function sumInvoiceDiscountForBill(promotions, billId) {
  return sumPromotionAmountForBill(promotions, billId, 'invoice_discount');
}

function returnKind(row) {
  const kind = String(row?.kind ?? '').trim();
  if (kind === 'damage' || kind === 'price_change') return kind;
  return 'item_return';
}

/** Credit from an item return applied to one invoice (or the opening-balance id). */
function sumItemReturnForBill(returnsRows, billId) {
  const id = String(billId ?? '').trim();
  if (!id) return 0;
  let sum = 0;
  for (const row of Array.isArray(returnsRows) ? returnsRows : []) {
    if (returnKind(row) !== 'item_return') continue;
    if (Array.isArray(row.billAllocations)) {
      for (const alloc of row.billAllocations) {
        if (String(alloc?.billId ?? '').trim() !== id) continue;
        sum += toNonNegMoney(alloc?.amount ?? alloc?.cashAmount);
      }
      continue;
    }
    if (String(row.billId ?? '').trim() !== id) continue;
    sum += toNonNegMoney(row?.amount);
  }
  return Math.round(sum * 100) / 100;
}

/** Latest item-return date that credited a bill (YYYY-MM-DD), or ''. */
function latestItemReturnDateForBill(returnsRows, billId) {
  const id = String(billId ?? '').trim();
  if (!id) return '';
  let latest = '';
  for (const row of Array.isArray(returnsRows) ? returnsRows : []) {
    if (returnKind(row) !== 'item_return') continue;
    let credited = false;
    if (Array.isArray(row.billAllocations)) {
      credited = row.billAllocations.some(
        (alloc) =>
          String(alloc?.billId ?? '').trim() === id &&
          toNonNegMoney(alloc?.amount ?? alloc?.cashAmount) > 0,
      );
    } else {
      credited =
        String(row.billId ?? '').trim() === id && toNonNegMoney(row?.amount) > 0;
    }
    if (!credited) continue;
    const d = String(row.date ?? '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d > latest) latest = d;
  }
  return latest;
}

/** Invoice total still to be paid after discounts, rule cashback, and item returns on that invoice. */
function payableBillTotal(bill, promotions = [], returnsRows = []) {
  const base = toNonNegMoney(bill?.totalAmount);
  const reductions =
    sumRuleCashbackForBill(promotions, bill?.id) +
    sumInvoiceDiscountForBill(promotions, bill?.id) +
    sumItemReturnForBill(returnsRows, bill?.id);
  return Math.max(0, Math.round((base - reductions) * 100) / 100);
}

/** Matches backend `paymentCreditToCustomer`. */
export function paymentCreditToCustomer(p) {
  if (!isPaymentCreditActive(p)) return 0;
  const cheques = getPaymentCheques(p);
  const cdm = cdmPortion(p);
  const onlineTransfer = onlineTransferPortion(p);
  if (cheques.length > 0) {
    const cash = toNonNegMoney(p?.cashAmount);
    const activeCheques = cheques
      .filter((c) => !c.chequeReturned)
      .reduce((s, c) => s + toNonNegMoney(c.amount), 0);
    return toNonNegMoney(cash + activeCheques + cdm + onlineTransfer);
  }
  const total = toNonNegMoney(p?.amount);
  if (total > 0) return total;
  return toNonNegMoney(p?.cashAmount) + toNonNegMoney(p?.chequeAmount) + cdm + onlineTransfer;
}

/** Amount collected on the receipt, including cheques that later bounce. */
export function paymentSettlementCredit(p) {
  if (!isPaymentCreditActive(p)) return 0;
  if (p?.cancelled) return 0;
  const total = toNonNegMoney(p?.amount);
  if (total > 0) return total;
  const cheques = getPaymentCheques(p);
  const cdm = cdmPortion(p);
  const onlineTransfer = onlineTransferPortion(p);
  if (cheques.length > 0) {
    const cash = toNonNegMoney(p?.cashAmount);
    const chequeSum = cheques.reduce((s, c) => s + toNonNegMoney(c.amount), 0);
    return toNonNegMoney(cash + chequeSum + cdm + onlineTransfer);
  }
  return toNonNegMoney(p?.cashAmount) + toNonNegMoney(p?.chequeAmount) + cdm + onlineTransfer;
}

const RETURN_CHEQUE_PREFIX = 'return-cheque:';

export function returnChequeBillId(paymentId, chequeId) {
  return `${RETURN_CHEQUE_PREFIX}${String(paymentId ?? '').trim()}:${String(chequeId ?? '').trim()}`;
}

export function isReturnChequeBillId(billId) {
  return String(billId ?? '').startsWith(RETURN_CHEQUE_PREFIX);
}

function paymentEventTime(p) {
  const created = String(p?.createdAt ?? '').trim();
  if (created) return created;
  const date = String(p?.date ?? '').slice(0, 10);
  return date ? `${date}T12:00:00` : '';
}

export function listCustomerReturnedCheques(customer, payments) {
  if (!customer) return [];
  const rows = [];
  for (const p of Array.isArray(payments) ? payments : []) {
    if (p.customerId !== customer.id) continue;
    if (!isPaymentCreditActive(p)) continue;
    for (const c of getPaymentCheques(p)) {
      if (!c.chequeReturned) continue;
      const amount = toNonNegMoney(c.amount);
      if (amount <= 0) continue;
      const returnAt = String(
        c.chequeReturnedAt || p.createdAt || `${String(p.date || '').slice(0, 10)}T12:00:00`,
      );
      rows.push({
        id: returnChequeBillId(p.id, c.id),
        paymentId: String(p.id ?? '').trim(),
        chequeId: String(c.id ?? '').trim(),
        amount,
        returnAt,
        returnDate: returnAt.slice(0, 10),
        chequeNumber: String(c.chequeNumber ?? '').trim(),
        chequeBank: String(c.chequeBank ?? '').trim(),
        chequeDate: String(c.chequeDate ?? '').slice(0, 10),
        receiptNumber: String(p.billNumber ?? '').trim(),
        paymentDate: String(p.date ?? '').slice(0, 10),
        returnedBy: String(c.chequeReturnedBy ?? '').trim(),
        returnNote: String(c.chequeReturnedNote ?? '').trim(),
      });
    }
  }
  rows.sort((a, b) => a.returnAt.localeCompare(b.returnAt) || a.id.localeCompare(b.id));
  return rows;
}

function returnChequePayableByPayment(rc, payment) {
  if (!rc || !payment) return false;
  if (rc.paymentId && rc.paymentId === String(payment.id ?? '').trim()) return false;
  const payAt = paymentEventTime(payment);
  if (!rc.returnAt || !payAt) return false;
  return rc.returnAt <= payAt;
}

function getPaymentBillCashAllocations(p) {
  if (!Array.isArray(p?.billCashAllocations)) return [];
  return p.billCashAllocations
    .map((a) => ({
      billId: String(a?.billId ?? '').trim(),
      cashAmount: toNonNegMoney(a?.cashAmount ?? a?.amount ?? 0),
    }))
    .filter((a) => a.billId && a.cashAmount > 0);
}

/** Synthetic invoice id for a customer's opening balance (`pastBill`). */
export function openingBalanceBillId(customerId) {
  return `${String(customerId ?? '').trim()}-opening`;
}

export function isOpeningBalanceBillId(billId, customerId) {
  const id = String(billId ?? '').trim();
  const cid = String(customerId ?? '').trim();
  return Boolean(id && cid && id === `${cid}-opening`);
}

export function openingBalanceBillDate(customer) {
  const created = String(customer?.createdAt ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(created)) return created;
  const due = String(customer?.dueDate ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '';
}

function openingBalanceDueDate(customer, billDate, settlementDays) {
  const due = String(customer?.dueDate ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(due)) return due;
  return addDaysToYmd(billDate, settlementDays);
}

function comparePaymentsChronological(a, b) {
  const cmp = String(a.date ?? '').localeCompare(String(b.date ?? ''));
  if (cmp !== 0) return cmp;
  return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
}

/**
 * Apply each payment in order.
 * Settlement credit includes cheques that later bounce, so those invoices stay paid.
 * The bounce is a separate return-cheque balance, paid before opening balance and invoices
 * when the collector is not splitting the receipt by hand.
 */
function forEachCustomerSettlementApplication(
  customer,
  bills,
  payments,
  promotions = [],
  onApply,
  returnsRows = [],
) {
  const nk = normalizeCustomerName(customer.name);
  const custBills = sortBillsChronological(
    (Array.isArray(bills) ? bills : []).filter(
      (b) => normalizeCustomerName(b.customerName) === nk,
    ),
  );
  const paidByBillId = new Map();
  for (const b of custBills) {
    const id = String(b.id ?? '').trim();
    if (id) paidByBillId.set(id, 0);
  }

  const pastOwed = toNonNegMoney(customer.pastBill);
  let pastPaid = 0;
  const openingId = openingBalanceBillId(customer.id);
  const openingCredit = openingId ? sumItemReturnForBill(returnsRows, openingId) : 0;
  const pastRoom = Math.max(0, toNonNegMoney(pastOwed - openingCredit));
  if (pastRoom > 0 && openingId) paidByBillId.set(openingId, 0);

  const returnCheques = listCustomerReturnedCheques(customer, payments);
  const paidByReturnChequeId = new Map();
  const returnById = new Map();
  for (const rc of returnCheques) {
    paidByReturnChequeId.set(rc.id, 0);
    returnById.set(rc.id, rc);
  }
  const billById = new Map(custBills.map((b) => [String(b.id ?? '').trim(), b]));
  const custPayments = (Array.isArray(payments) ? payments : [])
    .filter((p) => p.customerId === customer.id)
    .sort(comparePaymentsChronological);
  const note = (info) => {
    if (typeof onApply === 'function') onApply(info);
  };

  const applyReturn = (payment, rc, want) => {
    const current = paidByReturnChequeId.get(rc.id) || 0;
    const room = Math.max(0, toNonNegMoney(rc.amount - current));
    const toward = Math.min(room, toNonNegMoney(want));
    if (toward <= 0) return 0;
    const next = toNonNegMoney(current + toward);
    paidByReturnChequeId.set(rc.id, next);
    note({
      payment,
      kind: 'return',
      billId: rc.id,
      toward,
      remainingAfter: toNonNegMoney(Math.max(0, rc.amount - next)),
      settled: rc.amount - next <= 0.009,
      returnCheque: rc,
    });
    return toward;
  };

  const applyOpening = (payment, want) => {
    if (!openingId || pastRoom <= 0) return 0;
    const room = Math.max(0, toNonNegMoney(pastRoom - pastPaid));
    const toward = Math.min(room, toNonNegMoney(want));
    if (toward <= 0) return 0;
    pastPaid = toNonNegMoney(pastPaid + toward);
    paidByBillId.set(openingId, pastPaid);
    const remaining = toNonNegMoney(Math.max(0, pastRoom - pastPaid));
    note({
      payment,
      kind: 'opening',
      billId: openingId,
      toward,
      remainingAfter: remaining,
      settled: remaining <= 0.009,
    });
    return toward;
  };

  const applyBill = (payment, billId, want) => {
    if (!paidByBillId.has(billId)) return 0;
    const bill = billById.get(billId);
    const total = payableBillTotal(bill, promotions, returnsRows);
    const current = paidByBillId.get(billId) || 0;
    const room = Math.max(0, toNonNegMoney(total - current));
    const toward = Math.min(room, toNonNegMoney(want));
    if (toward <= 0) return 0;
    const next = toNonNegMoney(current + toward);
    paidByBillId.set(billId, next);
    const remaining = toNonNegMoney(Math.max(0, total - next));
    note({
      payment,
      kind: 'bill',
      billId,
      bill,
      toward,
      remainingAfter: remaining,
      settled: remaining <= 0.009,
      billTotal: total,
    });
    return toward;
  };

  for (const p of custPayments) {
    const credit = paymentSettlementCredit(p);
    if (credit <= 0) continue;
    const explicit = getPaymentBillCashAllocations(p);
    if (explicit.length > 0) {
      // Never apply more than this receipt actually credited (stale splits after a
      // reduced/doubled payment must not clear invoices).
      let remaining = credit;
      for (const { billId, cashAmount } of explicit) {
        if (remaining <= 0.009) break;
        const want = Math.min(toNonNegMoney(cashAmount), remaining);
        if (want <= 0) continue;
        let applied = 0;
        if (isReturnChequeBillId(billId)) {
          const rc = returnById.get(billId);
          if (!rc || !returnChequePayableByPayment(rc, p)) continue;
          applied = applyReturn(p, rc, want);
        } else if (openingId && billId === openingId) {
          applied = applyOpening(p, want);
        } else {
          applied = applyBill(p, billId, want);
        }
        remaining = toNonNegMoney(remaining - applied);
      }
      continue;
    }

    let remaining = credit;
    for (const rc of returnCheques) {
      if (remaining <= 0.009) break;
      if (!returnChequePayableByPayment(rc, p)) continue;
      remaining = toNonNegMoney(remaining - applyReturn(p, rc, remaining));
    }
    remaining = toNonNegMoney(remaining - applyOpening(p, remaining));
    for (const bill of custBills) {
      if (remaining <= 0.009) break;
      const id = String(bill.id ?? '').trim();
      if (!id) continue;
      remaining = toNonNegMoney(remaining - applyBill(p, id, remaining));
    }
  }

  return { paidByBillId, pastPaid, paidByReturnChequeId, custBills, returnCheques };
}

/**
 * Per-bill paid amounts after processing payments in order.
 * Explicit splits apply only to the chosen invoices and return cheques.
 * Other payments pay return cheques first, then pastBill, then oldest bills.
 */
function computeBillPaymentAllocation(customer, bills, payments, promotions = [], returnsRows = []) {
  return forEachCustomerSettlementApplication(
    customer,
    bills,
    payments,
    promotions,
    undefined,
    returnsRows,
  );
}

/**
 * Each approved payment’s amount applied to a specific invoice (FIFO or explicit allocation).
 * Opening past-bill amounts are not included — those have no invoice date for aging.
 */
export function listCustomerBillPaymentAllocations(customer, bills, payments, promotions = []) {
  if (!customer) return [];
  const allocations = [];
  forEachCustomerSettlementApplication(customer, bills, payments, promotions, (info) => {
    if (!info.toward || info.toward <= 0) return;
    const payment = info.payment;
    const paymentDate = String(payment?.date ?? '').slice(0, 10);
    if (info.kind === 'return') {
      const rc = info.returnCheque;
      allocations.push({
        paymentId: String(payment?.id ?? '').trim(),
        paymentDate,
        recordedBy: String(payment?.recordedBy ?? '').trim(),
        bill: {
          id: rc.id,
          date: rc.returnDate,
          invoiceNumber: rc.chequeNumber ? `RC ${rc.chequeNumber}` : 'Return cheque',
          totalAmount: rc.amount,
          isReturnCheque: true,
        },
        amount: toNonNegMoney(info.toward),
        isReturnCheque: true,
      });
      return;
    }
    if (info.kind !== 'bill' || !info.bill) return;
    allocations.push({
      paymentId: String(payment?.id ?? '').trim(),
      paymentDate,
      recordedBy: String(payment?.recordedBy ?? '').trim(),
      bill: info.bill,
      amount: toNonNegMoney(info.toward),
    });
  });
  return allocations;
}

function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysToYmd(ymd, days) {
  if (!ymd || String(ymd).length < 10) return '';
  const d = new Date(
    parseInt(ymd.slice(0, 4), 10),
    parseInt(ymd.slice(5, 7), 10) - 1,
    parseInt(ymd.slice(8, 10), 10),
  );
  d.setDate(d.getDate() + (Number(days) || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetweenYmd(fromYmd, toYmd) {
  if (!fromYmd || !toYmd || fromYmd.length < 10 || toYmd.length < 10) return 0;
  const t0 = new Date(
    parseInt(fromYmd.slice(0, 4), 10),
    parseInt(fromYmd.slice(5, 7), 10) - 1,
    parseInt(fromYmd.slice(8, 10), 10),
  ).getTime();
  const t1 = new Date(
    parseInt(toYmd.slice(0, 4), 10),
    parseInt(toYmd.slice(5, 7), 10) - 1,
    parseInt(toYmd.slice(8, 10), 10),
  ).getTime();
  return Math.max(0, Math.round((t1 - t0) / (24 * 60 * 60 * 1000)));
}

export function billDetailsLine(bill, { includeStockId = true } = {}) {
  const parts = [];
  const invoiceNumber = String(bill.invoiceNumber ?? '').trim();
  if (invoiceNumber) parts.push(includeStockId ? `Inv ${invoiceNumber}` : `Invoice ${invoiceNumber}`);
  if (includeStockId) {
    const stockId = String(bill.stockId ?? '').trim();
    if (stockId) parts.push(`Stock ${stockId}`);
  }
  const bagParts = [];
  for (const [key, label] of [
    ['tokyo', 'Tokyo'],
    ['samudra', 'Samudra'],
    ['atlas', 'Atlas'],
    ['nippon', 'Nippon'],
  ]) {
    const n = Number(bill[`${key}Bags`]) || 0;
    if (n > 0) bagParts.push(`${label} ${n} bags`);
  }
  if (bagParts.length) parts.push(bagParts.join(', '));
  const line = parts.join(' · ');
  if (line) return line;
  const amt = toNonNegMoney(bill.totalAmount);
  return amt > 0 ? `Total LKR ${amt}` : 'Credit bill';
}

function settlementDaysForCustomer(cust) {
  const n = Number(cust?.overdueDays);
  if (Number.isFinite(n) && n >= 0) return n;
  return DEFAULT_OVERDUE_DAYS;
}

/** Bill date plus the customer's credit days (`overdueDays`, default 14). */
export function settleBeforeYmd(billDate, customer) {
  return addDaysToYmd(String(billDate ?? '').slice(0, 10), settlementDaysForCustomer(customer));
}

function sortBillsChronological(bills) {
  return [...bills].sort((a, b) => {
    const cmp = String(a.date).localeCompare(String(b.date));
    if (cmp !== 0) return cmp;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

function isYmd(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '').slice(0, 10));
}

/**
 * Date a cheque is realized: later of converting date and deposit date when deposited.
 * Falls back to the converting date when it has not been deposited yet.
 */
export function chequeRealizeYmd(cheque) {
  const converting = String(cheque?.chequeDate ?? '').slice(0, 10);
  const deposited = String(cheque?.chequeDepositedAt ?? '').slice(0, 10);
  const convertingOk = isYmd(converting);
  const depositedOk = Boolean(cheque?.chequeDeposited) && isYmd(deposited);
  if (convertingOk && depositedOk) return deposited > converting ? deposited : converting;
  if (convertingOk) return converting;
  if (depositedOk) return deposited;
  return '';
}

/**
 * Split a payment into dated slices. Cash, CDM, and transfers use the receipt date.
 * Each cheque uses its realizing date. Earliest money is consumed first, so the date
 * that finishes a bill is the realizing date of the last rupee that cleared it.
 */
function paymentRealizeSlices(payment, credit, { includeReturnedCheques }) {
  const paymentDate = String(payment?.date ?? '').slice(0, 10);
  const fallback = isYmd(paymentDate) ? paymentDate : '';
  let remaining = toNonNegMoney(credit);
  const cheques = getPaymentCheques(payment).filter((c) => {
    if (toNonNegMoney(c.amount) <= 0) return false;
    if (!includeReturnedCheques && c.chequeReturned) return false;
    return true;
  });
  const slices = [];
  for (const c of cheques) {
    if (remaining <= 0.009) break;
    const amt = Math.min(remaining, toNonNegMoney(c.amount));
    remaining = toNonNegMoney(remaining - amt);
    const realized = chequeRealizeYmd(c);
    slices.push({ date: isYmd(realized) ? realized : fallback, left: amt });
  }
  if (remaining > 0.009) slices.push({ date: fallback, left: remaining });
  slices.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return slices;
}

function createRealizeDateCursor(payment, credit, options) {
  const slices = paymentRealizeSlices(payment, credit, options);
  const fallback = String(payment?.date ?? '').slice(0, 10);
  return (amount) => {
    let left = toNonNegMoney(amount);
    if (left <= 0) return isYmd(fallback) ? fallback : '';
    let date = '';
    for (const slice of slices) {
      if (left <= 0.009) break;
      if (slice.left <= 0.009) continue;
      const take = Math.min(slice.left, left);
      slice.left = toNonNegMoney(slice.left - take);
      left = toNonNegMoney(left - take);
      if (take > 0.009 && isYmd(slice.date)) date = slice.date;
    }
    if (!isYmd(date) && isYmd(fallback)) return fallback;
    return date;
  };
}

function rememberSettlingPaymentDate(paymentDateByBillId, billId, paymentDate) {
  if (!paymentDateByBillId || !billId || paymentDateByBillId.has(billId)) return;
  const ymd = String(paymentDate ?? '').slice(0, 10);
  if (isYmd(ymd)) paymentDateByBillId.set(billId, ymd);
}

/** Date (YYYY-MM-DD) when each bill was fully cleared, using cheque realizing dates. */
function buildSettledDateByBillId(
  custBills,
  custPayments,
  pastBillAmount = 0,
  customerId = '',
  promotions = [],
  paymentDateByBillId = null,
) {
  const settledByBillId = new Map();
  const sortedBills = sortBillsChronological(custBills);
  const runningPaid = new Map();
  for (const b of sortedBills) {
    const id = String(b.id ?? '').trim();
    if (id) runningPaid.set(id, 0);
  }

  const pastOwed = toNonNegMoney(pastBillAmount);
  let pastPaid = 0;
  const openingId = customerId ? openingBalanceBillId(customerId) : '';
  if (pastOwed > 0 && openingId) runningPaid.set(openingId, 0);

  for (const p of [...custPayments].sort(comparePaymentsChronological)) {
    let credit = paymentCreditToCustomer(p);
    if (credit <= 0) continue;
    const payDate = String(p.date ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) continue;

    const explicit = getPaymentBillCashAllocations(p);
    const dateOf = createRealizeDateCursor(p, paymentCreditToCustomer(p), {
      includeReturnedCheques: false,
    });
    const markSettled = (billId, toward, cleared) => {
      if (toward <= 0.009) return;
      const settledOn = dateOf(toward);
      if (!billId || !cleared || settledByBillId.has(billId)) return;
      if (!isYmd(settledOn)) return;
      settledByBillId.set(billId, settledOn);
      rememberSettlingPaymentDate(paymentDateByBillId, billId, payDate);
    };
    if (explicit.length > 0) {
      for (const { billId, cashAmount } of explicit) {
        if (credit <= 0.009) break;
        if (openingId && billId === openingId) {
          const room = Math.max(0, toNonNegMoney(pastOwed - pastPaid));
          const toward = Math.min(room, cashAmount, credit);
          pastPaid = toNonNegMoney(pastPaid + toward);
          runningPaid.set(openingId, pastPaid);
          credit = toNonNegMoney(credit - toward);
          markSettled(openingId, toward, pastOwed > 0 && pastPaid >= pastOwed - 0.009);
          continue;
        }
        if (!runningPaid.has(billId)) continue;
        const bill = sortedBills.find((b) => String(b.id ?? '').trim() === billId);
        const total = payableBillTotal(bill, promotions);
        const current = runningPaid.get(billId) || 0;
        const room = Math.max(0, toNonNegMoney(total - current));
        const toward = Math.min(room, cashAmount, credit);
        const next = toNonNegMoney(current + toward);
        runningPaid.set(billId, next);
        credit = toNonNegMoney(credit - toward);
        markSettled(billId, toward, next >= total - 0.009);
      }
      continue;
    }

    if (pastOwed > pastPaid) {
      const toward = Math.min(pastOwed - pastPaid, credit);
      pastPaid = toNonNegMoney(pastPaid + toward);
      credit = toNonNegMoney(credit - toward);
      markSettled(openingId, toward, Boolean(openingId) && pastPaid >= pastOwed - 0.009);
    }

    for (const bill of sortedBills) {
      if (credit <= 0) break;
      const id = String(bill.id ?? '').trim();
      if (!id) continue;
      const total = payableBillTotal(bill, promotions);
      const current = runningPaid.get(id) || 0;
      const room = Math.max(0, toNonNegMoney(total - current));
      const toward = Math.min(room, credit);
      const next = toNonNegMoney(current + toward);
      runningPaid.set(id, next);
      credit = toNonNegMoney(credit - toward);
      markSettled(id, toward, next >= total - 0.009);
    }
  }

  return settledByBillId;
}

function buildSettledDateByBillIdForCustomer(
  customer,
  bills,
  payments,
  promotions = [],
  returnsRows = [],
  paymentDateByBillId = null,
) {
  const settledByBillId = new Map();
  if (!customer) return settledByBillId;
  const cursors = new WeakMap();
  const { paidByBillId, pastPaid, custBills } = forEachCustomerSettlementApplication(
    customer,
    bills,
    payments,
    promotions,
    (info) => {
      const payment = info.payment;
      if (!payment || !(info.toward > 0)) return;
      let dateOf = cursors.get(payment);
      if (!dateOf) {
        dateOf = createRealizeDateCursor(payment, paymentSettlementCredit(payment), {
          includeReturnedCheques: true,
        });
        cursors.set(payment, dateOf);
      }
      const settledOn = dateOf(info.toward);
      if (!info.settled || !info.billId || settledByBillId.has(info.billId)) return;
      if (!isYmd(settledOn)) return;
      settledByBillId.set(info.billId, settledOn);
      rememberSettlingPaymentDate(paymentDateByBillId, info.billId, payment?.date);
    },
    returnsRows,
  );

  // Item returns can clear a bill without a final payment application — mark those settled too.
  const openingId = openingBalanceBillId(customer.id);
  const pastOwed = toNonNegMoney(customer.pastBill);
  const openingCredit = openingId ? sumItemReturnForBill(returnsRows, openingId) : 0;
  const openingPayable = Math.max(0, Math.round((pastOwed - openingCredit) * 100) / 100);
  if (
    openingId &&
    openingPayable > 0 &&
    Math.round((openingPayable - toNonNegMoney(pastPaid)) * 100) / 100 <= 0.009 &&
    !settledByBillId.has(openingId)
  ) {
    const returnDate = latestItemReturnDateForBill(returnsRows, openingId);
    const fallback = openingBalanceBillDate(customer);
    const settledOn = isYmd(returnDate) ? returnDate : fallback;
    if (isYmd(settledOn)) settledByBillId.set(openingId, settledOn);
  } else if (openingId && openingPayable <= 0.009 && openingCredit > 0 && !settledByBillId.has(openingId)) {
    const returnDate = latestItemReturnDateForBill(returnsRows, openingId);
    const fallback = openingBalanceBillDate(customer);
    const settledOn = isYmd(returnDate) ? returnDate : fallback;
    if (isYmd(settledOn)) settledByBillId.set(openingId, settledOn);
  }

  for (const bill of custBills || []) {
    const id = String(bill.id ?? '').trim();
    if (!id || settledByBillId.has(id)) continue;
    const total = payableBillTotal(bill, promotions, returnsRows);
    const paid = toNonNegMoney(paidByBillId.get(id) || 0);
    if (total > 0.009 && Math.round((total - paid) * 100) / 100 > 0.009) continue;
    if (total <= 0.009 && sumItemReturnForBill(returnsRows, id) <= 0) continue;
    const returnDate = latestItemReturnDateForBill(returnsRows, id);
    const billDate = String(bill.date ?? '').slice(0, 10);
    const settledOn = isYmd(returnDate) ? returnDate : billDate;
    if (isYmd(settledOn)) settledByBillId.set(id, settledOn);
  }

  return settledByBillId;
}

/** Map bill id → settled date when fully paid (FIFO, explicit allocations, or item returns). */
export function buildBillSettledDateLookup(
  customers,
  bills,
  payments,
  promotions = [],
  returnsRows = [],
) {
  const settledByBillId = new Map();
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const safeBills = Array.isArray(bills) ? bills : [];
  const safePayments = Array.isArray(payments) ? payments : [];
  const safeReturns = Array.isArray(returnsRows) ? returnsRows : [];
  const registeredNk = new Set();

  for (const cust of safeCustomers) {
    const nk = normalizeCustomerName(cust.name);
    if (!nk) continue;
    registeredNk.add(nk);
    for (const [id, date] of buildSettledDateByBillIdForCustomer(
      cust,
      safeBills,
      safePayments,
      promotions,
      safeReturns,
    )) {
      settledByBillId.set(id, date);
    }
  }

  const orphanBillsByNk = new Map();
  for (const bill of safeBills) {
    const nk = normalizeCustomerName(bill.customerName);
    if (!nk || registeredNk.has(nk)) continue;
    if (!orphanBillsByNk.has(nk)) orphanBillsByNk.set(nk, []);
    orphanBillsByNk.get(nk).push(bill);
  }

  for (const [nk, obills] of orphanBillsByNk) {
    const custPayments = safePayments.filter((p) => normalizeCustomerName(p.customerName) === nk);
    for (const [id, date] of buildSettledDateByBillId(obills, custPayments, 0, '', promotions)) {
      settledByBillId.set(id, date);
    }
    for (const bill of obills) {
      const id = String(bill.id ?? '').trim();
      if (!id || settledByBillId.has(id)) continue;
      const total = payableBillTotal(bill, promotions, safeReturns);
      if (total > 0.009) continue;
      if (sumItemReturnForBill(safeReturns, id) <= 0) continue;
      const returnDate = latestItemReturnDateForBill(safeReturns, id);
      const billDate = String(bill.date ?? '').slice(0, 10);
      const settledOn = isYmd(returnDate) ? returnDate : billDate;
      if (isYmd(settledOn)) settledByBillId.set(id, settledOn);
    }
  }

  return settledByBillId;
}

/** True when approved payments / item returns have fully cleared the bill (no outstanding balance). */
export function isBillFullySettled(
  bill,
  customers,
  bills,
  payments,
  promotions = [],
  returnsRows = [],
) {
  const nk = normalizeCustomerName(bill?.customerName);
  const id = String(bill?.id ?? '').trim();
  const total = payableBillTotal(bill, promotions, returnsRows);
  if (!id || total <= 0) return total <= 0 && sumItemReturnForBill(returnsRows, id) > 0;

  const cust = (Array.isArray(customers) ? customers : []).find(
    (c) => normalizeCustomerName(c.name) === nk,
  );

  if (cust) {
    const { paidByBillId } = computeBillPaymentAllocation(
      cust,
      bills,
      payments,
      promotions,
      returnsRows,
    );
    const paid = paidByBillId.get(id) || 0;
    return Math.round((total - paid) * 100) / 100 <= 0;
  }

  const obills = sortBillsChronological(
    (Array.isArray(bills) ? bills : []).filter((b) => normalizeCustomerName(b.customerName) === nk),
  );
  let paySum = 0;
  for (const p of Array.isArray(payments) ? payments : []) {
    if (normalizeCustomerName(p.customerName) === nk) paySum += paymentCreditToCustomer(p);
  }
  let remainingCredit = paySum;
  for (const b of obills) {
    const bTotal = payableBillTotal(b, promotions, returnsRows);
    const paidToward = Math.min(bTotal, remainingCredit);
    remainingCredit -= paidToward;
    const bId = String(b.id ?? '').trim();
    if (bId === id) return Math.round((bTotal - paidToward) * 100) / 100 <= 0;
  }
  return false;
}

/**
 * All unpaid credit bills (pending), including those not yet overdue.
 * Same payment allocation as backend `/api/overdue-bills` / `/api/pending-bills`.
 *
 * @param {Array} customers — from `/api/customers` (uses `overdueDays` when present)
 * @param {Array} bills — from `/api/bills`
 * @param {Array} payments — from `/api/payments`
 */
export function buildPendingBillRows(
  customers = [],
  bills = [],
  payments = [],
  { includeOrphanBills = true, promotions = [], returnsRows = [] } = {},
) {
  const todayYmd = todayYmdLocal();
  const rows = [];
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const safeBills = Array.isArray(bills) ? bills : [];
  const safePayments = Array.isArray(payments) ? payments : [];

  const pushRow = (row) => {
    const isOverdue = Boolean(row.dueDate && todayYmd > row.dueDate);
    rows.push({
      ...row,
      daysOverdue: isOverdue ? daysBetweenYmd(row.dueDate, todayYmd) : 0,
    });
  };

  for (const cust of safeCustomers) {
    const settlementDays = settlementDaysForCustomer(cust);
    const { paidByBillId, pastPaid, custBills, paidByReturnChequeId, returnCheques } =
      computeBillPaymentAllocation(cust, safeBills, safePayments, promotions, returnsRows);

    const pastOwed = toNonNegMoney(cust.pastBill);
    const openingPayable = Math.max(
      0,
      Math.round((pastOwed - sumItemReturnForBill(returnsRows, openingBalanceBillId(cust.id))) * 100) / 100,
    );
    const openingRemaining = Math.max(0, Math.round((openingPayable - pastPaid) * 100) / 100);
    if (openingRemaining > 0) {
      const billDate = openingBalanceBillDate(cust);
      const due = openingBalanceDueDate(cust, billDate, settlementDays);
      pushRow({
        id: openingBalanceBillId(cust.id),
        customerName: cust.name,
        billDate,
        dueDate: due,
        daysFromBillDate: daysBetweenYmd(billDate, todayYmd),
        outstandingAmount: openingRemaining,
        billTotal: openingPayable,
        invoiceNumber: 'Opening',
        details: 'Opening balance',
        settlementDays,
        isOpeningBalance: true,
      });
    }

    for (const bill of custBills) {
      const total = payableBillTotal(bill, promotions, returnsRows);
      const id = String(bill.id ?? '').trim();
      const paidTowardBill = id ? paidByBillId.get(id) || 0 : 0;
      const remaining = Math.round((total - paidTowardBill) * 100) / 100;
      if (remaining <= 0) continue;
      const due = addDaysToYmd(bill.date, settlementDays);
      pushRow({
        id: bill.id,
        customerName: cust.name,
        billDate: bill.date,
        dueDate: due,
        daysFromBillDate: daysBetweenYmd(bill.date, todayYmd),
        outstandingAmount: remaining,
        billTotal: total,
        invoiceNumber: String(bill.invoiceNumber ?? '').trim(),
        details: billDetailsLine(bill),
        settlementDays,
      });
    }

    for (const rc of returnCheques || []) {
      const paid = paidByReturnChequeId?.get(rc.id) || 0;
      const remaining = Math.round((rc.amount - paid) * 100) / 100;
      if (remaining <= 0) continue;
      const label = rc.chequeNumber ? `#${rc.chequeNumber}` : 'Return cheque';
      pushRow({
        id: rc.id,
        customerName: cust.name,
        billDate: rc.returnDate,
        dueDate: rc.returnDate,
        daysFromBillDate: daysBetweenYmd(rc.returnDate, todayYmd),
        outstandingAmount: remaining,
        billTotal: rc.amount,
        invoiceNumber: label,
        details: ['Return cheque', rc.chequeBank || null, rc.receiptNumber ? `receipt ${rc.receiptNumber}` : null]
          .filter(Boolean)
          .join(' · '),
        settlementDays,
        isReturnCheque: true,
      });
    }
  }

  if (includeOrphanBills) {
    const registeredNk = new Set(safeCustomers.map((c) => normalizeCustomerName(c.name)));
    const orphanBillsByNk = new Map();
    for (const bill of safeBills) {
      const nk = normalizeCustomerName(bill.customerName);
      if (registeredNk.has(nk)) continue;
      if (!orphanBillsByNk.has(nk)) orphanBillsByNk.set(nk, []);
      orphanBillsByNk.get(nk).push(bill);
    }

    for (const [nk, obills] of orphanBillsByNk) {
      let paySum = 0;
      for (const p of safePayments) {
        if (normalizeCustomerName(p.customerName) === nk) paySum += paymentCreditToCustomer(p);
      }
      let remainingCredit = paySum;
      for (const bill of sortBillsChronological(obills)) {
        const total = payableBillTotal(bill, promotions, returnsRows);
        const paidTowardBill = Math.min(total, remainingCredit);
        remainingCredit -= paidTowardBill;
        const remaining = Math.round((total - paidTowardBill) * 100) / 100;
        if (remaining <= 0) continue;
        const due = addDaysToYmd(bill.date, DEFAULT_OVERDUE_DAYS);
        const name = String(bill.customerName ?? '').trim() || 'Unknown';
        pushRow({
          id: bill.id,
          customerName: name,
          billDate: bill.date,
          dueDate: due,
          daysFromBillDate: daysBetweenYmd(bill.date, todayYmd),
          outstandingAmount: remaining,
          billTotal: total,
          invoiceNumber: String(bill.invoiceNumber ?? '').trim(),
          details: billDetailsLine(bill),
        });
      }
    }
  }

  rows.sort((a, b) => {
    const shopCmp = String(a.customerName ?? '').localeCompare(String(b.customerName ?? ''));
    if (shopCmp !== 0) return shopCmp;
    if (Boolean(a.isReturnCheque) !== Boolean(b.isReturnCheque)) {
      return a.isReturnCheque ? -1 : 1;
    }
    if (Boolean(a.isOpeningBalance) !== Boolean(b.isOpeningBalance)) {
      return a.isOpeningBalance ? -1 : 1;
    }
    const dateCmp = String(a.billDate ?? '').localeCompare(String(b.billDate ?? ''));
    if (dateCmp !== 0) return dateCmp;
    return (Number(b.outstandingAmount) || 0) - (Number(a.outstandingAmount) || 0);
  });
  return rows;
}

/**
 * All credit bills for one customer with settlement status (paid / partial / open).
 * Explicit per-bill allocations are honored; other payments use FIFO.
 * Newest bill date first.
 */
export function buildCustomerInvoiceRows(
  customer,
  bills = [],
  payments = [],
  promotions = [],
  returnsRows = [],
) {
  if (!customer) return [];
  const todayYmd = todayYmdLocal();
  const settlementDays = settlementDaysForCustomer(customer);
  const paymentDateByBillId = new Map();
  const settledByBillId = buildSettledDateByBillIdForCustomer(
    customer,
    bills,
    payments,
    promotions,
    returnsRows,
    paymentDateByBillId,
  );
  const { paidByBillId, pastPaid, custBills, paidByReturnChequeId, returnCheques } =
    computeBillPaymentAllocation(customer, bills, payments, promotions, returnsRows);

  const rows = [];
  const pastOwed = toNonNegMoney(customer.pastBill);
  const openingId = openingBalanceBillId(customer.id);
  const openingPayable = Math.max(
    0,
    Math.round((pastOwed - sumItemReturnForBill(returnsRows, openingId)) * 100) / 100,
  );
  if (openingPayable > 0) {
    const paidTowardOpening = toNonNegMoney(pastPaid);
    const outstanding = Math.max(0, Math.round((openingPayable - paidTowardOpening) * 100) / 100);
    const billDate = openingBalanceBillDate(customer);
    const dueDate = openingBalanceDueDate(customer, billDate, settlementDays);
    const isOverdue = Boolean(dueDate && todayYmd > dueDate && outstanding > 0);
    let status = 'open';
    if (outstanding <= 0) status = 'settled';
    else if (paidTowardOpening > 0) status = 'partial';
    let settledDate = openingId ? settledByBillId.get(openingId) || '' : '';
    const paymentDate = openingId ? paymentDateByBillId.get(openingId) || '' : '';
    if (status === 'settled' && !settledDate && openingId) {
      const returnDate = latestItemReturnDateForBill(returnsRows, openingId);
      settledDate = isYmd(returnDate) ? returnDate : String(billDate ?? '').slice(0, 10);
    }
    const billDateYmd = String(billDate ?? '').slice(0, 10);
    const daysToSettle =
      settledDate && /^\d{4}-\d{2}-\d{2}$/.test(billDateYmd)
        ? daysBetweenYmd(billDateYmd, settledDate)
        : null;
    rows.push({
      id: openingId,
      isOpeningBalance: true,
      invoiceNumber: 'Opening',
      billDate,
      dueDate,
      settlementDays,
      settledDate,
      paymentDate,
      daysToSettle,
      billTotal: openingPayable,
      paidAmount: paidTowardOpening,
      outstandingAmount: outstanding,
      status,
      details: 'Opening balance',
      daysLeftUntilDue: dueDate && todayYmd <= dueDate ? daysBetweenYmd(todayYmd, dueDate) : 0,
      daysOverdue: isOverdue ? daysBetweenYmd(dueDate, todayYmd) : 0,
      isOverdue,
    });
  }

  for (const bill of custBills) {
    const total = payableBillTotal(bill, promotions, returnsRows);
    const id = String(bill.id ?? '').trim();
    const paidTowardBill = id ? paidByBillId.get(id) || 0 : 0;
    const outstanding = Math.round((total - paidTowardBill) * 100) / 100;
    const dueDate = addDaysToYmd(bill.date, settlementDays);
    const isOverdue = Boolean(dueDate && todayYmd > dueDate && outstanding > 0);
    let status = 'open';
    if (outstanding <= 0) status = 'settled';
    else if (paidTowardBill > 0) status = 'partial';

    let settledDate = bill.id ? settledByBillId.get(bill.id) || '' : '';
    const paymentDate = id ? paymentDateByBillId.get(id) || '' : '';
    if (status === 'settled' && !settledDate && id) {
      const returnDate = latestItemReturnDateForBill(returnsRows, id);
      const billDateYmdFallback = String(bill.date ?? '').slice(0, 10);
      settledDate = isYmd(returnDate) ? returnDate : billDateYmdFallback;
    }
    const billDateYmd = String(bill.date ?? '').slice(0, 10);
    const daysToSettle =
      settledDate && /^\d{4}-\d{2}-\d{2}$/.test(billDateYmd)
        ? daysBetweenYmd(billDateYmd, settledDate)
        : null;

    rows.push({
      id: bill.id,
      invoiceNumber: String(bill.invoiceNumber ?? '').trim(),
      billDate: bill.date,
      dueDate,
      settlementDays,
      settledDate,
      paymentDate,
      daysToSettle,
      billTotal: total,
      paidAmount: paidTowardBill,
      outstandingAmount: outstanding,
      status,
      details: billDetailsLine(bill, { includeStockId: false }),
      daysLeftUntilDue: dueDate && todayYmd <= dueDate ? daysBetweenYmd(todayYmd, dueDate) : 0,
      daysOverdue: isOverdue ? daysBetweenYmd(dueDate, todayYmd) : 0,
      isOverdue,
    });
  }

  for (const rc of returnCheques || []) {
    const paid = toNonNegMoney(paidByReturnChequeId?.get(rc.id) || 0);
    const outstanding = Math.max(0, Math.round((rc.amount - paid) * 100) / 100);
    if (outstanding <= 0.009) continue;
    const label = rc.chequeNumber ? `#${rc.chequeNumber}` : 'Return cheque';
    const dueDate = rc.returnDate;
    const isOverdue = Boolean(dueDate && todayYmd > dueDate && outstanding > 0);
    rows.push({
      id: rc.id,
      isReturnCheque: true,
      billDate: rc.returnDate,
      dueDate,
      settlementDays,
      settledDate: '',
      daysToSettle: null,
      billTotal: rc.amount,
      paidAmount: paid,
      outstandingAmount: outstanding,
      status: paid > 0 ? 'partial' : 'open',
      invoiceNumber: label,
      details: ['Return cheque', rc.chequeBank || null, rc.receiptNumber ? `receipt ${rc.receiptNumber}` : null]
        .filter(Boolean)
        .join(' · '),
      daysLeftUntilDue: 0,
      daysOverdue: isOverdue ? daysBetweenYmd(dueDate, todayYmd) : 0,
      isOverdue,
    });
  }

  rows.sort((a, b) => {
    const rank = (row) => {
      if (row.isOpeningBalance) return 0;
      if (row.isReturnCheque) return 1;
      return 2;
    };
    const rankCmp = rank(a) - rank(b);
    if (rankCmp !== 0) return rankCmp;
    return String(b.billDate).localeCompare(String(a.billDate));
  });
  return rows;
}

const OVERDUE_PAYMENT_SORTS = new Set(['paymentDate', 'settledDate', 'daysPastCredit']);

/**
 * Compare overdue payment rows. Dates and overdue days with no value stay at the end.
 * Default is newest payment date first.
 */
export function compareOverduePayments(a, b, sortKey = 'paymentDate', sortDir = 'desc') {
  const key = OVERDUE_PAYMENT_SORTS.has(sortKey) ? sortKey : 'paymentDate';
  const dir = sortDir === 'asc' ? 1 : -1;
  let cmp = 0;
  if (key === 'daysPastCredit') {
    const av = Number(a?.daysPastCredit);
    const bv = Number(b?.daysPastCredit);
    const aOk = Number.isFinite(av);
    const bOk = Number.isFinite(bv);
    if (aOk && bOk) cmp = (av - bv) * dir;
    else if (aOk !== bOk) return aOk ? -1 : 1;
  } else {
    const av = String(a?.[key] ?? '').slice(0, 10);
    const bv = String(b?.[key] ?? '').slice(0, 10);
    const aOk = /^\d{4}-\d{2}-\d{2}$/.test(av);
    const bOk = /^\d{4}-\d{2}-\d{2}$/.test(bv);
    if (aOk && bOk) cmp = av.localeCompare(bv) * dir;
    else if (aOk !== bOk) return aOk ? -1 : 1;
  }
  if (cmp !== 0) return cmp;
  const byName = String(a?.customerName ?? '').localeCompare(String(b?.customerName ?? ''));
  if (byName !== 0) return byName;
  return (Number(b?.amount) || 0) - (Number(a?.amount) || 0);
}

/**
 * Bills (and opening balances) that were fully paid after the customer's credit window.
 * Credit window is bill date + `overdueDays` (default 14), or the opening-balance due date.
 */
export function buildOverduePaymentRows(
  customers = [],
  bills = [],
  payments = [],
  promotions = [],
  returnsRows = [],
) {
  const rows = [];
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const safeBills = Array.isArray(bills) ? bills : [];
  const safePayments = Array.isArray(payments) ? payments : [];
  const registeredNk = new Set();

  const pushLateSettlement = (row) => {
    const settledDate = String(row.settledDate ?? '').slice(0, 10);
    const dueDate = String(row.dueDate ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(settledDate) || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return;
    if (settledDate <= dueDate) return;
    const amount = Math.round((Number(row.amount) || 0) * 100) / 100;
    if (amount <= 0.009) return;
    rows.push({
      id: String(row.id ?? '').trim() || `${row.customerName}-${settledDate}-${rows.length}`,
      settledDate,
      paymentDate: String(row.paymentDate ?? '').slice(0, 10),
      customerName: String(row.customerName ?? '').trim() || '—',
      description: String(row.description ?? '').trim() || 'Credit bill',
      amount,
      billDate: String(row.billDate ?? '').slice(0, 10),
      dueDate,
      settlementDays: row.settlementDays,
      daysToSettle: row.daysToSettle,
      daysPastCredit: daysBetweenYmd(dueDate, settledDate),
      isOpeningBalance: Boolean(row.isOpeningBalance),
    });
  };

  for (const cust of safeCustomers) {
    const nk = normalizeCustomerName(cust.name);
    if (nk) registeredNk.add(nk);
    const invoices = buildCustomerInvoiceRows(cust, safeBills, safePayments, promotions, returnsRows);
    for (const inv of invoices) {
      if (inv.isReturnCheque || inv.status !== 'settled') continue;
      pushLateSettlement({
        id: inv.id,
        settledDate: inv.settledDate,
        paymentDate: inv.paymentDate,
        dueDate: inv.dueDate,
        amount: inv.billTotal,
        customerName: cust.name,
        description: inv.details,
        billDate: inv.billDate,
        settlementDays: inv.settlementDays,
        daysToSettle: inv.daysToSettle,
        isOpeningBalance: inv.isOpeningBalance,
      });
    }
  }

  const orphanByNk = new Map();
  for (const bill of safeBills) {
    const nk = normalizeCustomerName(bill.customerName);
    if (!nk || registeredNk.has(nk)) continue;
    if (!orphanByNk.has(nk)) orphanByNk.set(nk, []);
    orphanByNk.get(nk).push(bill);
  }

  for (const [nk, obills] of orphanByNk) {
    const custPayments = safePayments.filter((p) => normalizeCustomerName(p.customerName) === nk);
    const paymentDateByBillId = new Map();
    const settledByBillId = buildSettledDateByBillId(
      obills,
      custPayments,
      0,
      '',
      promotions,
      paymentDateByBillId,
    );
    const settlementDays = DEFAULT_OVERDUE_DAYS;
    for (const bill of obills) {
      const id = String(bill.id ?? '').trim();
      const billDate = String(bill.date ?? '').slice(0, 10);
      const settledDate = id ? settledByBillId.get(id) || '' : '';
      pushLateSettlement({
        id,
        settledDate,
        paymentDate: id ? paymentDateByBillId.get(id) || '' : '',
        dueDate: addDaysToYmd(billDate, settlementDays),
        amount: payableBillTotal(bill, promotions, returnsRows),
        customerName: bill.customerName,
        description: billDetailsLine(bill),
        billDate,
        settlementDays,
        daysToSettle: /^\d{4}-\d{2}-\d{2}$/.test(settledDate)
          ? daysBetweenYmd(billDate, settledDate)
          : null,
        isOpeningBalance: false,
      });
    }
  }

  rows.sort((a, b) => compareOverduePayments(a, b, 'paymentDate', 'desc'));
  return rows;
}

function roundAlignMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Return cheques, then opening balance, then oldest bills — same order as an unsplit receipt. */
function compareForAccountCredit(a, b) {
  if (Boolean(a.isReturnCheque) !== Boolean(b.isReturnCheque)) return a.isReturnCheque ? -1 : 1;
  if (Boolean(a.isOpeningBalance) !== Boolean(b.isOpeningBalance)) return a.isOpeningBalance ? -1 : 1;
  const dateCmp = String(a.billDate ?? '').localeCompare(String(b.billDate ?? ''));
  if (dateCmp !== 0) return dateCmp;
  return String(a.id ?? '').localeCompare(String(b.id ?? ''));
}

function accountAdjustmentRow(amount) {
  const today = todayYmdLocal();
  return {
    id: 'account-balance',
    isAccountAdjustment: true,
    billDate: today,
    dueDate: today,
    outstandingAmount: amount,
    billTotal: amount,
    paidAmount: 0,
    invoiceNumber: 'Balance',
    details: 'Other charges not on an invoice',
    daysOverdue: 0,
    isOverdue: false,
    daysLeftUntilDue: 0,
    status: 'open',
  };
}

/**
 * Make the outstanding rows add up to Amount to pay.
 * Credits not tied to one document (target promotions, price drops, unallocated returns)
 * reduce the oldest open balances. Extra charges are added as their own row.
 * Settled invoice history is kept unless `hideSettled` is set.
 */
export function alignOutstandingRowsToAmount(rows, amountToPay, { hideSettled = false } = {}) {
  const target = roundAlignMoney(Math.max(0, Number(amountToPay) || 0));
  const next = (Array.isArray(rows) ? rows : []).map((row) => ({
    ...row,
    outstandingAmount: roundAlignMoney(row.outstandingAmount),
  }));
  const sum = roundAlignMoney(next.reduce((total, row) => total + (Number(row.outstandingAmount) || 0), 0));
  const delta = roundAlignMoney(target - sum);

  if (delta > 0.009) {
    next.push(accountAdjustmentRow(delta));
  } else if (delta < -0.009) {
    let credit = roundAlignMoney(-delta);
    for (const row of [...next].sort(compareForAccountCredit)) {
      if (credit <= 0.009) break;
      const outstanding = Number(row.outstandingAmount) || 0;
      if (outstanding <= 0.009) continue;
      const take = roundAlignMoney(Math.min(outstanding, credit));
      row.outstandingAmount = roundAlignMoney(outstanding - take);
      row.paidAmount = roundAlignMoney((Number(row.paidAmount) || 0) + take);
      row.accountCredit = roundAlignMoney((Number(row.accountCredit) || 0) + take);
      if (row.outstandingAmount <= 0.009) {
        row.outstandingAmount = 0;
        row.status = 'settled';
        row.isOverdue = false;
        row.daysOverdue = 0;
      } else if (row.status === 'open') {
        row.status = 'partial';
      }
      credit = roundAlignMoney(credit - take);
      if ((Number(row.accountCredit) || 0) > 0.009) {
        const note = 'Includes account credit';
        const details = String(row.details || '').trim();
        if (!details.includes(note)) row.details = details ? `${details} · ${note}` : note;
      }
    }
  }

  if (!hideSettled) return next;
  return next.filter((row) => (Number(row.outstandingAmount) || 0) > 0.009);
}

/** Outstanding credit bills for one customer (optional: exclude a payment when editing). */
export function buildCustomerOutstandingBills(
  customers = [],
  bills = [],
  payments = [],
  customerId,
  { excludePaymentId = null, promotions = [], returnsRows = [] } = {},
) {
  const idKey = String(customerId ?? '').trim();
  const cust = (Array.isArray(customers) ? customers : []).find(
    (c) => String(c.id ?? '').trim() === idKey,
  );
  if (!cust) return [];
  const pay = excludePaymentId
    ? (Array.isArray(payments) ? payments : []).filter((p) => p.id !== excludePaymentId)
    : payments;
  return buildPendingBillRows([cust], bills, pay, {
    includeOrphanBills: false,
    promotions,
    returnsRows,
  });
}

/**
 * All returned customer cheques with settlement progress (paid / outstanding / settled date).
 * Includes both unsettled and fully settled return cheques.
 */
export function buildReturnChequeRows(customers = [], bills = [], payments = [], promotions = []) {
  const todayYmd = todayYmdLocal();
  const rows = [];
  const safeCustomers = Array.isArray(customers) ? customers : [];
  const safeBills = Array.isArray(bills) ? bills : [];
  const safePayments = Array.isArray(payments) ? payments : [];

  for (const cust of safeCustomers) {
    const { paidByReturnChequeId, returnCheques } = computeBillPaymentAllocation(
      cust,
      safeBills,
      safePayments,
      promotions,
    );
    const settledByBillId = buildSettledDateByBillIdForCustomer(
      cust,
      safeBills,
      safePayments,
      promotions,
    );

    for (const rc of returnCheques || []) {
      const paid = toNonNegMoney(paidByReturnChequeId?.get(rc.id) || 0);
      const outstanding = Math.round((rc.amount - paid) * 100) / 100;
      const settled = outstanding <= 0.009;
      const settledDate = settled ? settledByBillId.get(rc.id) || '' : '';
      rows.push({
        id: rc.id,
        rowKey: rc.id,
        customerId: String(cust.id ?? '').trim(),
        customerName: String(cust.name ?? '').trim() || '—',
        chequeNumber: rc.chequeNumber || '',
        chequeBank: rc.chequeBank || '',
        chequeDate: rc.chequeDate || '',
        returnDate: rc.returnDate || '',
        receiptNumber: rc.receiptNumber || '',
        paymentDate: rc.paymentDate || '',
        returnedBy: rc.returnedBy || '',
        returnNote: rc.returnNote || '',
        customerContact: String(cust.contactNumber ?? '').trim(),
        customerLocation: String(cust.location ?? '').trim(),
        paymentId: rc.paymentId || '',
        amount: rc.amount,
        paidAmount: paid,
        outstandingAmount: Math.max(0, outstanding),
        settled,
        settledDate,
        daysFromReturn: daysBetweenYmd(rc.returnDate, todayYmd),
      });
    }
  }

  rows.sort((a, b) => {
    if (a.settled !== b.settled) return a.settled ? 1 : -1;
    const byReturn = String(a.returnDate ?? '').localeCompare(String(b.returnDate ?? ''));
    if (byReturn !== 0) return byReturn;
    const byShop = String(a.customerName ?? '').localeCompare(String(b.customerName ?? ''));
    if (byShop !== 0) return byShop;
    return String(a.chequeNumber ?? '').localeCompare(String(b.chequeNumber ?? ''));
  });
  return rows;
}
