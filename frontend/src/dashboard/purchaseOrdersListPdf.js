import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatProductNameWithCode } from './brandTheme';
import {
  effectivePoChequeDate,
  isPoBankTransferPayment,
  isPoCashPayment,
} from './poChequeDisplay';
import { poLineItems } from './poItems';

const MARGIN = 8;

function display(value) {
  const s = String(value ?? '').trim();
  return s || '—';
}

function formatDisplayDate(value) {
  const s = String(value ?? '').trim();
  if (!s) return '—';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function formatQty(value) {
  if (value === '' || value == null) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function formatMoney(value) {
  if (value === '' || value == null) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function displayFilter(value, fallback = 'All') {
  const s = String(value ?? '').trim();
  return s || fallback;
}

/** Payments still in force: returned and cancelled cheques are left out. */
function activePayments(po) {
  return (Array.isArray(po?.cheques) ? po.cheques : []).filter((c) => {
    if (!c || typeof c !== 'object') return false;
    if (c.cancelled || c.chequeReturned) return false;
    if (isPoCashPayment(c)) return (Number(c.amount) || 0) > 0;
    return Boolean(
      String(c.chequeNumber ?? '').trim() ||
        String(c.chequeDate ?? '').trim() ||
        (Number(c.amount) || 0) > 0,
    );
  });
}

function chequeNumberLabel(payment) {
  if (isPoCashPayment(payment)) return 'Cash';
  if (isPoBankTransferPayment(payment)) {
    const ref = String(payment.chequeNumber ?? '').trim();
    return ref ? `Bank transfer ${ref}` : 'Bank transfer';
  }
  return String(payment.chequeNumber ?? '').trim();
}

function chequeRealisingDate(payment) {
  if (!payment || isPoCashPayment(payment)) return '';
  return effectivePoChequeDate(payment);
}

/**
 * One line per item, and extra lines when a PO has more payments than items.
 * Quantity and unit price stay on the item's first line so they are not repeated.
 * A single-item PO repeats the item name on later cheque lines.
 */
export function buildPurchaseOrderExportRows(purchaseOrders) {
  const out = [];
  for (const po of Array.isArray(purchaseOrders) ? purchaseOrders : []) {
    const items = poLineItems(po);
    const payments = activePayments(po);
    const count = Math.max(items.length, payments.length, 1);
    const singleItem = items.length === 1 ? items[0] : null;
    const singleItemName = singleItem
      ? formatProductNameWithCode(singleItem.product) || singleItem.product
      : '';
    for (let i = 0; i < count; i++) {
      const item = items[i] || null;
      const payment = payments[i] || null;
      const itemName = item
        ? formatProductNameWithCode(item.product) || item.product
        : singleItemName;
      out.push({
        date: String(po?.date ?? '').trim(),
        poNumber: String(po?.poNumber ?? '').trim(),
        lorryNumber: String(po?.vehicleNumber ?? '').trim(),
        location: String(po?.distributionLocation ?? '').trim(),
        itemName,
        amount: item ? Number(item.quantity) || 0 : '',
        unitPrice: item ? Number(item.unitPrice) || 0 : '',
        chequeNumber: payment ? chequeNumberLabel(payment) : '',
        chequeAmount:
          payment && payment.amount != null && payment.amount !== '' ? Number(payment.amount) || 0 : '',
        chequeRealisingDate: payment ? chequeRealisingDate(payment) : '',
        cancelled: Boolean(po?.cancelled),
      });
    }
  }
  return out;
}

export function purchaseOrderExportTableBody(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => [
    formatDisplayDate(row.date),
    row.cancelled && row.poNumber ? `${row.poNumber} (cancelled)` : display(row.poNumber),
    display(row.lorryNumber),
    display(row.location),
    display(row.itemName),
    formatQty(row.amount),
    display(row.chequeNumber),
    formatMoney(row.unitPrice),
    formatMoney(row.chequeAmount),
    formatDisplayDate(row.chequeRealisingDate),
  ]);
}

function addPageFooters(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount} · A4 landscape`, MARGIN, pageHeight - 5);
    doc.setTextColor(0, 0, 0);
  }
}

const TABLE_HEAD = [[
  'Date',
  'PO number',
  'Lorry number',
  'Location',
  'Item name',
  'Amount',
  'Cheque number',
  'Per invoice price / unit',
  'Cheque amount',
  'Cheque realising date',
]];

/**
 * Download the purchase orders currently shown by the page filters.
 */
export function downloadPurchaseOrdersListPdf(data = {}) {
  const {
    rows = [],
    filters = {},
    shopName = '',
    generatedAt = new Date(),
  } = data;
  const exportRows = buildPurchaseOrderExportRows(rows);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Purchase orders', MARGIN, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const shop = String(shopName ?? '').trim();
  const dateStr = generatedAt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const subtitle = [
    shop,
    `${rows.length} purchase order${rows.length === 1 ? '' : 's'}`,
    `Generated ${dateStr}`,
  ]
    .filter(Boolean)
    .join('  ·  ');
  doc.text(subtitle, MARGIN, 17);
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 21,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Filter', 'Value']],
    body: [
      ['Search', displayFilter(filters.search, 'None')],
      ['From date', displayFilter(filters.dateFrom)],
      ['To date', displayFilter(filters.dateTo)],
      ['Distributor', displayFilter(filters.distributor, 'All distributors')],
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.2, valign: 'middle' },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 80 } },
  });

  const startY = (doc.lastAutoTable?.finalY || 40) + 4;
  const body = purchaseOrderExportTableBody(exportRows);

  autoTable(doc, {
    startY,
    margin: { left: MARGIN, right: MARGIN, bottom: 10 },
    head: TABLE_HEAD,
    body: body.length > 0 ? body : [['—', '—', '—', '—', 'No matching purchase orders', '—', '—', '—', '—', '—']],
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.15, valign: 'middle', overflow: 'linebreak' },
    headStyles: {
      fillColor: [79, 70, 229],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 6.5,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 18 },
      1: { cellWidth: 24 },
      2: { cellWidth: 22 },
      3: { cellWidth: 28 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 16, halign: 'right' },
      6: { cellWidth: 28 },
      7: { cellWidth: 24, halign: 'right' },
      8: { cellWidth: 22, halign: 'right' },
      9: { cellWidth: 24 },
    },
  });

  addPageFooters(doc);
  const stamp = generatedAt.toISOString().slice(0, 10);
  doc.save(`purchase-orders-${stamp}.pdf`);
}
