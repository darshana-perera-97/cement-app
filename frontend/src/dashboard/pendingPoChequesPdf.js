import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const MARGIN = 8;

function display(value) {
  const s = String(value ?? '').trim();
  return s || '—';
}

function displayFilter(value, fallback = 'All') {
  const s = String(value ?? '').trim();
  return s || fallback;
}

function formatDisplayDate(value) {
  const s = String(value ?? '').trim();
  if (!s) return '—';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s;
}

function formatMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function convertingLabel(row) {
  const date = formatDisplayDate(row?.chequeDate);
  if (String(row?.chequeAction ?? '').trim() === 'hold') {
    const hold = formatDisplayDate(row?.holdUntil || row?.chequeDate);
    return hold !== '—' ? `${date} (held until ${hold})` : `${date} (on hold)`;
  }
  return date;
}

function addPageFooters(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - MARGIN, pageHeight - 6, { align: 'right' });
  }
}

export function pendingPoChequeExportRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => [
    display(row.product),
    display(row.distributorName),
    display(row.poNumber),
    display(row.bankLabel),
    convertingLabel(row),
    formatMoney(row.amount),
  ]);
}

export function downloadPendingPoChequesPdf(data = {}) {
  const { rows = [], filters = {}, shopName = '', generatedAt = new Date() } = data;
  const list = Array.isArray(rows) ? rows : [];
  const total = list.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Cheques issued for purchases', MARGIN, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const shop = String(shopName ?? '').trim();
  const dateStr = generatedAt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(
    [shop, `${list.length} cheque${list.length === 1 ? '' : 's'}`, `Generated ${dateStr}`]
      .filter(Boolean)
      .join('  ·  '),
    MARGIN,
    17,
  );
  doc.setTextColor(0, 0, 0);

  autoTable(doc, {
    startY: 21,
    margin: { left: MARGIN, right: MARGIN },
    head: [['Filter', 'Value']],
    body: [
      ['Company', displayFilter(filters.company, 'All companies')],
      ['Search', displayFilter(filters.search, 'None')],
    ],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.2, valign: 'middle' },
    headStyles: { fillColor: [241, 245, 249], textColor: [51, 65, 85], fontStyle: 'bold' },
    tableWidth: 281,
    columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 249 } },
  });

  const startY = (doc.lastAutoTable?.finalY || 40) + 4;
  const body = pendingPoChequeExportRows(list);

  autoTable(doc, {
    startY,
    margin: { left: MARGIN, right: MARGIN, bottom: 12 },
    head: [['Product', 'Company', 'PO #', 'Bank · Cheque #', 'Converting date', 'Amount (LKR)']],
    body:
      body.length > 0
        ? body
        : [['—', '—', '—', 'No matching purchase cheques', '—', '—']],
    foot: body.length > 0 ? [['', '', '', '', 'Total', formatMoney(total)]] : undefined,
    tableWidth: 281,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.3, valign: 'middle', overflow: 'linebreak' },
    headStyles: {
      fillColor: [180, 83, 9],
      textColor: 255,
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    footStyles: {
      fillColor: [255, 247, 237],
      textColor: [120, 53, 15],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 58 },
      1: { cellWidth: 62 },
      2: { cellWidth: 22 },
      3: { cellWidth: 54 },
      4: { cellWidth: 52 },
      5: { cellWidth: 33, halign: 'right' },
    },
  });

  addPageFooters(doc);
  const stamp = generatedAt.toISOString().slice(0, 10);
  doc.save(`purchase-cheques-${stamp}.pdf`);
}
