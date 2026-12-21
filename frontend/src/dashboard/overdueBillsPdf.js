import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function formatLkr(n) {
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}

function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysFromYmdToToday(fromYmd, toYmd = todayYmdLocal()) {
  if (!fromYmd || !toYmd || fromYmd.length < 10 || toYmd.length < 10) return null;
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

function daysFromBillDateForRow(row) {
  if (row?.daysFromBillDate != null && row.daysFromBillDate !== '') return row.daysFromBillDate;
  return daysFromYmdToToday(row?.billDate) ?? 0;
}

function groupRowsByShop(rows) {
  const groups = new Map();
  for (const row of rows) {
    const shop = String(row.customerName ?? '').trim() || 'Unknown';
    if (!groups.has(shop)) groups.set(shop, []);
    groups.get(shop).push(row);
  }

  return [...groups.entries()]
    .map(([shop, bills]) => ({ shop, bills }))
    .sort((a, b) => a.shop.localeCompare(b.shop));
}

function buildGroupedTableBody(rows, { billNoun = 'overdue bill' } = {}) {
  const body = [];
  const subtotalRowIndices = new Set();

  for (const { shop, bills } of groupRowsByShop(rows)) {
    const sortedBills = [...bills].sort((a, b) => {
      const dueCmp = String(a.dueDate ?? '').localeCompare(String(b.dueDate ?? ''));
      if (dueCmp !== 0) return dueCmp;
      return (Number(b.outstandingAmount) || 0) - (Number(a.outstandingAmount) || 0);
    });

    const shopOutstanding = sortedBills.reduce((sum, r) => sum + (Number(r.outstandingAmount) || 0), 0);
    const shopBillTotal = sortedBills.reduce((sum, r) => sum + (Number(r.billTotal) || 0), 0);
    for (const bill of sortedBills) {
      body.push([
        shop,
        String(bill.invoiceNumber ?? '').trim() || '—',
        String(bill.details ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
        String(bill.billDate ?? ''),
        String(daysFromBillDateForRow(bill)),
        String(bill.dueDate ?? ''),
        String(bill.daysOverdue ?? 0),
        formatLkr(bill.billTotal),
        formatLkr(bill.outstandingAmount),
        formatLkr(shopOutstanding),
      ]);
    }

    subtotalRowIndices.add(body.length);
    body.push([
      shop,
      '',
      `${sortedBills.length} ${billNoun}${sortedBills.length === 1 ? '' : 's'} — shop total`,
      '',
      '',
      '',
      '',
      formatLkr(shopBillTotal),
      formatLkr(shopOutstanding),
      formatLkr(shopOutstanding),
    ]);
  }

  return { body, subtotalRowIndices };
}

function isBillOverdue(bill) {
  return (Number(bill?.daysOverdue) || 0) > 0;
}

/**
 * Pending bills grouped by shop. Columns: shop, bill date, days from bill date, amount.
 * After each shop: overdue amount | total amount to be paid.
 */
function buildSalesPersonTableBody(rows) {
  const body = [];
  const subtotalRowIndices = new Set();
  let grandOverdue = 0;
  let grandTotal = 0;

  for (const { shop, bills } of groupRowsByShop(rows)) {
    const sortedBills = [...bills].sort((a, b) => {
      const dateCmp = String(a.billDate ?? '').localeCompare(String(b.billDate ?? ''));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.outstandingAmount) || 0) - (Number(a.outstandingAmount) || 0);
    });

    for (const bill of sortedBills) {
      body.push([
        shop,
        String(bill.billDate ?? ''),
        String(daysFromBillDateForRow(bill)),
        formatLkr(bill.outstandingAmount),
      ]);
    }

    const shopTotal = sortedBills.reduce((sum, r) => sum + (Number(r.outstandingAmount) || 0), 0);
    const shopOverdue = sortedBills
      .filter(isBillOverdue)
      .reduce((sum, r) => sum + (Number(r.outstandingAmount) || 0), 0);
    grandTotal += shopTotal;
    grandOverdue += shopOverdue;

    subtotalRowIndices.add(body.length);
    body.push([
      shop,
      'Overdue | Total to pay',
      '',
      `${formatLkr(shopOverdue)} | ${formatLkr(shopTotal)}`,
    ]);
  }

  return { body, subtotalRowIndices, grandOverdue, grandTotal };
}

/**
 * Build an A4 portrait PDF for sales staff — all pending bills per shop.
 * @param {Array<{ customerName: string, billDate: string, daysFromBillDate?: number, daysOverdue?: number, outstandingAmount: number }>} rows
 */
export function downloadSalesPersonOverduePdf(rows, options = {}) {
  const { generatedAt = new Date() } = options;
  const safeRows = rows || [];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();
  const tableW = pageW - margin * 2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('Sales person — pending bills', margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const dateStr = generatedAt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Generated: ${dateStr}`, margin, 22);
  doc.text(
    'All unpaid credit bills by shop. After each shop: overdue amount | total amount to be paid.',
    margin,
    27,
  );
  doc.setTextColor(0, 0, 0);

  const head = [['Shop name', 'Bill date', 'Days from bill date', 'Amount']];
  const { body, subtotalRowIndices, grandOverdue, grandTotal } = buildSalesPersonTableBody(safeRows);
  const tableBody = body.length === 0 ? [['—', '—', '0', formatLkr(0)]] : body;

  const foot =
    body.length === 0
      ? null
      : [
          [
            'Grand total',
            'Overdue | Total to pay',
            '',
            `${formatLkr(grandOverdue)} | ${formatLkr(grandTotal)}`,
          ],
        ];

  autoTable(doc, {
    head,
    body: tableBody,
    foot,
    startY: 32,
    margin: { top: 32, left: margin, right: margin, bottom: 16 },
    styles: { fontSize: 8, cellPadding: 1.8, overflow: 'linebreak', valign: 'top' },
    headStyles: {
      fillColor: [71, 85, 105],
      textColor: 255,
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 42 },
      1: { cellWidth: 28 },
      2: { halign: 'right', cellWidth: 32 },
      3: { halign: 'right', cellWidth: tableW - 42 - 28 - 32 },
    },
    tableWidth: tableW,
    showHead: 'everyPage',
    didParseCell(data) {
      if (data.section !== 'body' || !subtotalRowIndices.has(data.row.index)) return;
      data.cell.styles.fontStyle = 'bold';
      data.cell.styles.fillColor = [241, 245, 249];
      data.cell.styles.textColor = [15, 23, 42];
      if (data.column.index === 3) {
        data.cell.styles.textColor = [190, 18, 60];
      }
    },
  });

  const pageCount = doc.internal.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount} · A4`, margin, pageHeight - 8);
    doc.setTextColor(0, 0, 0);
  }

  const safeDate = generatedAt.toISOString().slice(0, 10);
  doc.save(`sales-person-pending-bills-${safeDate}.pdf`);
}

function downloadBillsAgingPdf(rows, options = {}) {
  const {
    generatedAt = new Date(),
    title = 'Overdue bills',
    note = 'Unpaid credit bills past each customer’s bill overdue window (default 14 days after bill date). Each shop lists individual bills plus total outstanding in LKR.',
    filePrefix = 'overdue-bills',
    billNoun = 'overdue bill',
    filterNote = '',
  } = options;
  const safeRows = rows || [];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const margin = 14;
  const pageW = doc.internal.pageSize.getWidth();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(title, margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const dateStr = generatedAt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Generated: ${dateStr}`, margin, 22);
  let noteY = 27;
  if (String(filterNote).trim()) {
    doc.text(String(filterNote).trim(), margin, noteY);
    noteY += 5;
  }
  const noteLines = doc.splitTextToSize(note, pageW - margin * 2);
  doc.text(noteLines, margin, noteY);
  doc.setTextColor(0, 0, 0);
  const tableStartY = noteY + noteLines.length * 4 + 2;

  const head = [
    [
      'Shop',
      'Invoice #',
      'Bill details',
      'Bill date',
      'Days from bill',
      'Due date',
      'Days overdue',
      'Bill amount',
      'Pending amount from bill',
      "Customer's Total Pending",
    ],
  ];
  const { body, subtotalRowIndices } = buildGroupedTableBody(safeRows, { billNoun });

  const grandOutstanding = safeRows.reduce((sum, r) => sum + (Number(r.outstandingAmount) || 0), 0);
  const grandBillTotal = safeRows.reduce((sum, r) => sum + (Number(r.billTotal) || 0), 0);
  const foot = [
    [
      '',
      '',
      '',
      '',
      '',
      '',
      'Grand total',
      formatLkr(grandBillTotal),
      formatLkr(grandOutstanding),
      formatLkr(grandOutstanding),
    ],
  ];

  autoTable(doc, {
    head,
    body: body.length > 0 ? body : [['—', '—', 'No bills', '—', '—', '—', '—', '0.00', '0.00', '0.00']],
    foot,
    startY: tableStartY,
    margin: { top: tableStartY, left: margin, right: margin, bottom: 16 },
    styles: { fontSize: 6.5, cellPadding: 1.3, overflow: 'linebreak', valign: 'top' },
    headStyles: {
      fillColor: [71, 85, 105],
      textColor: 255,
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 18 },
      2: { cellWidth: 30 },
      3: { cellWidth: 16 },
      4: {halign: 'right', cellWidth: 14 },
      5: { cellWidth: 16 },
      6: {halign: 'right', cellWidth: 12 },
      7: {halign: 'right', cellWidth: 20 },
      8: {halign: 'right', cellWidth: 20 },
      9: {halign: 'right', cellWidth: 22 },
    },
    tableWidth: pageW - margin * 2,
    showHead: 'everyPage',
    didParseCell(data) {
      if (data.section !== 'body' || !subtotalRowIndices.has(data.row.index)) return;
      data.cell.styles.fontStyle = 'bold';
      data.cell.styles.fillColor = [241, 245, 249];
      data.cell.styles.textColor = [15, 23, 42];
      if (data.column.index === 9) {
        data.cell.styles.textColor = [190, 18, 60];
      }
    },
  });

  const pageCount = doc.internal.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount} · A4`, margin, pageHeight - 8);
    doc.setTextColor(0, 0, 0);
  }

  const safeDate = generatedAt.toISOString().slice(0, 10);
  doc.save(`${filePrefix}-${safeDate}.pdf`);
}

/**
 * Build an A4 portrait PDF of overdue bills (multi-page when needed).
 * @param {Array<{ customerName: string, billDate: string, details: string, dueDate: string, daysFromBillDate?: number, daysOverdue: number, billTotal: number, outstandingAmount: number }>} rows
 */
export function downloadOverdueBillsPdf(rows, options = {}) {
  downloadBillsAgingPdf(rows, options);
}

/**
 * Pending bills PDF with the same columns as the overdue bills table.
 */
export function downloadPendingBillsPdf(rows, options = {}) {
  downloadBillsAgingPdf(rows, {
    ...options,
    title: 'Pending bills',
    note: 'Open credit bills after payments and item-return credits. Each shop lists individual bills plus total outstanding in LKR.',
    filePrefix: 'pending-bills',
    billNoun: 'pending bill',
  });
}
