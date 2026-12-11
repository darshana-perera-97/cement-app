import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { getCachedBrands } from './brandTheme';

const MARGIN = 12;

/** Preferred brand order for Monthly Target Reports. */
const PREFERRED_BRAND_KEYS = ['tokyo', 'samudra', 'nippon', 'atlas'];

function formatBags(n) {
  return (Number(n) || 0).toLocaleString();
}

function formatPct(pct) {
  if (pct == null || !Number.isFinite(Number(pct))) return '—';
  return `${Number(pct)}%`;
}

function formatBrandCell(n) {
  const v = Number(n) || 0;
  return v > 0 ? formatBags(v) : '—';
}

function bagCount(n) {
  return Math.round(Number(n) || 0);
}

function percentCell(pct) {
  if (pct == null || !Number.isFinite(Number(pct))) return '';
  return Number(pct);
}

function itemLabel(brand) {
  return String(brand?.label ?? '').trim() || brand.key;
}

function shortLabel(brand) {
  const label = itemLabel(brand);
  return label.length > 12 ? `${label.slice(0, 11)}…` : label;
}

function truncateShop(name) {
  const text = String(name ?? '').trim() || '—';
  return text.length > 28 ? `${text.slice(0, 27)}…` : text;
}

/**
 * Prefer Tokyo / Samudra / Nippon / Atlas when present; otherwise use catalog brands.
 * Caps the list so the PDF table cannot overflow into an infinite page-break loop.
 */
function resolveBrands(brands) {
  const list = Array.isArray(brands) && brands.length > 0 ? brands : getCachedBrands();
  const byKey = new Map(list.map((b) => [String(b.key || '').toLowerCase(), b]));
  const preferred = PREFERRED_BRAND_KEYS.map((key) => byKey.get(key)).filter(Boolean);
  if (preferred.length > 0) return preferred;
  return list.slice(0, 6);
}

/** Sold bags + free bags for one brand. */
function brandBagsWithFree(row, brandKey) {
  return bagCount(row?.byBrand?.[brandKey]) + bagCount(row?.freeByBrand?.[brandKey]);
}

/** Shop/total bags including free bags. */
function totalBagsWithFree(row) {
  return bagCount(row?.total) + bagCount(row?.freeBags);
}

function progressWithFree(row) {
  const target = bagCount(row?.monthlyTargetBags);
  if (target <= 0) return null;
  return Math.round((totalBagsWithFree(row) / target) * 1000) / 10;
}

function buildCombinedTotals(rows, brands, baseTotals = {}) {
  const byBrand = Object.fromEntries(brands.map((b) => [b.key, 0]));
  let total = 0;
  let monthlyTargetBags = 0;
  for (const row of rows) {
    for (const brand of brands) {
      byBrand[brand.key] += brandBagsWithFree(row, brand.key);
    }
    total += totalBagsWithFree(row);
    monthlyTargetBags += bagCount(row.monthlyTargetBags);
  }
  if (rows.length === 0 && baseTotals) {
    for (const brand of brands) {
      byBrand[brand.key] =
        bagCount(baseTotals.byBrand?.[brand.key]) + bagCount(baseTotals.freeByBrand?.[brand.key]);
    }
    total = bagCount(baseTotals.total) + bagCount(baseTotals.freeBags);
    monthlyTargetBags = bagCount(baseTotals.monthlyTargetBags);
  }
  const overallProgressPct =
    monthlyTargetBags > 0 ? Math.round((total / monthlyTargetBags) * 1000) / 10 : null;
  return { byBrand, total, monthlyTargetBags, overallProgressPct };
}

function buildHead(brands) {
  return [
    [
      'Shop name',
      ...brands.map((b) => shortLabel(b)),
      'Total',
      'Target',
      '%',
    ],
  ];
}

function buildBody(rows, brands) {
  if (rows.length === 0) {
    return [['—', ...brands.map(() => '—'), '0', '—', '—']];
  }
  return rows.map((r) => [
    truncateShop(r.shop),
    ...brands.map((b) => formatBrandCell(brandBagsWithFree(r, b.key))),
    formatBags(totalBagsWithFree(r)),
    r.monthlyTargetBags > 0 ? formatBags(r.monthlyTargetBags) : '—',
    formatPct(progressWithFree(r)),
  ]);
}

function buildFoot(rows, combined, brands) {
  if (rows.length === 0) return null;
  return [
    [
      `Total (${rows.length})`,
      ...brands.map((b) => formatBags(combined.byBrand?.[b.key] || 0)),
      formatBags(combined.total),
      combined.monthlyTargetBags > 0 ? formatBags(combined.monthlyTargetBags) : '—',
      formatPct(combined.overallProgressPct),
    ],
  ];
}

function addPageFooters(doc) {
  const pageCount = doc.internal.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setTextColor(100, 116, 139);
    doc.text(`Page ${i} of ${pageCount} · A4 landscape`, MARGIN, pageHeight - 8);
    doc.setTextColor(0, 0, 0);
  }
}

/**
 * Monthly Target Reports PDF for company unloading:
 * shop name + brand bag counts (sold + free combined). No separate free-bag columns.
 */
export function downloadMonthlyTargetReportPdf(data, options = {}) {
  const {
    monthLabel = '',
    rows = [],
    totals = { byBrand: {}, freeByBrand: {}, total: 0, freeBags: 0, monthlyTargetBags: 0 },
    brands = [],
    generatedAt = new Date(),
  } = data;
  const { monthSlug = '' } = options;
  const brandList = resolveBrands(brands);
  const safeRows = Array.isArray(rows) ? rows : [];
  const combined = buildCombinedTotals(safeRows, brandList, totals);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text('Monthly Target Reports', MARGIN, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const dateStr = generatedAt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Generated: ${dateStr}  ·  Month: ${monthLabel}`, MARGIN, 20);
  doc.text('Each brand total includes free bags for that brand.', MARGIN, 25);
  doc.setTextColor(0, 0, 0);

  const brandCount = brandList.length;
  const totalBagsCol = brandCount + 1;
  const lastNumericCol = brandCount + 3;
  const head = buildHead(brandList);
  const body = buildBody(safeRows, brandList);
  const foot = buildFoot(safeRows, combined, brandList);

  // ellipsize (not linebreak) avoids jspdf-autotable printFullRow infinite recursion
  // when a wrapped row is taller than the page.
  autoTable(doc, {
    styles: {
      fontSize: 8,
      cellPadding: 1.5,
      overflow: 'ellipsize',
      valign: 'middle',
      minCellHeight: 6,
    },
    headStyles: {
      fillColor: [71, 85, 105],
      textColor: 255,
      fontStyle: 'bold',
      halign: 'center',
      overflow: 'ellipsize',
      fontSize: 7.5,
      cellPadding: 1.5,
    },
    footStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      overflow: 'ellipsize',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    margin: { top: 12, left: MARGIN, right: MARGIN, bottom: 14 },
    head,
    body,
    foot,
    startY: 28,
    columnStyles: {
      0: { halign: 'left', cellWidth: 48, overflow: 'ellipsize' },
      [totalBagsCol]: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head') return;
      const col = hookData.column.index;
      if (col >= 1 && col <= lastNumericCol) {
        hookData.cell.styles.halign = 'right';
      }
    },
  });

  addPageFooters(doc);

  const slug = monthSlug || generatedAt.toISOString().slice(0, 7);
  doc.save(`monthly-target-report-${slug}.pdf`);
}

/**
 * Monthly Target Reports Excel — brand columns include free bags; no separate free columns.
 */
export function downloadMonthlyTargetReportExcel(data, options = {}) {
  const {
    monthLabel = '',
    rows = [],
    totals = { byBrand: {}, freeByBrand: {}, total: 0, freeBags: 0, monthlyTargetBags: 0 },
    brands = [],
    generatedAt = new Date(),
  } = data;
  const { monthSlug = '' } = options;
  const brandList = resolveBrands(brands);
  const safeRows = Array.isArray(rows) ? rows : [];
  const combined = buildCombinedTotals(safeRows, brandList, totals);

  const head = [
    'Shop name',
    ...brandList.map((b) => itemLabel(b)),
    'Total bags',
    'Monthly target',
    'Completed %',
  ];

  const body = safeRows.map((r) => [
    r.shop || '—',
    ...brandList.map((b) => brandBagsWithFree(r, b.key)),
    totalBagsWithFree(r),
    r.monthlyTargetBags > 0 ? bagCount(r.monthlyTargetBags) : '',
    percentCell(progressWithFree(r)),
  ]);

  const foot =
    safeRows.length === 0
      ? []
      : [
          [
            `Total (${safeRows.length} shop${safeRows.length === 1 ? '' : 's'})`,
            ...brandList.map((b) => bagCount(combined.byBrand?.[b.key])),
            bagCount(combined.total),
            combined.monthlyTargetBags > 0 ? bagCount(combined.monthlyTargetBags) : '',
            percentCell(combined.overallProgressPct),
          ],
        ];

  const sheetData = [
    ['Monthly Target Reports'],
    [`Month: ${monthLabel}`],
    [
      `Generated: ${generatedAt.toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })}`,
    ],
    ['Each brand total includes free bags for that brand.'],
    [],
    head,
    ...body,
    ...(foot.length ? [[], ...foot] : []),
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(sheetData);
  worksheet['!cols'] = head.map((label, index) => ({
    wch: index === 0 ? 28 : Math.max(14, String(label).length + 2),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Monthly targets');
  const slug = monthSlug || generatedAt.toISOString().slice(0, 7);
  XLSX.writeFile(workbook, `monthly-target-report-${slug}.xlsx`);
}
