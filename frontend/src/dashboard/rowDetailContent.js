import { Link } from 'react-router-dom';
import { canEditDetails } from '../auth';
import {
  BrandFieldCell,
  BrandSectionShell,
  BrandSections,
  NoteBlock,
  SummaryField,
  SummaryGrid,
  brandHasBags,
  brandHasLoadActivity,
  displayText,
  formatAmount,
  formatDateTime,
  formatMoney,
} from './detailModalShared';
import { useBagProducts } from './BagProductsContext';
import { formatBrandLabel, formatProductNameWithCode } from './brandTheme';
import { getPaymentCheques, getPaymentCdmDeposits, getPaymentOnlineTransfers, cdmPortion, onlineTransferPortion } from './paymentCheques';
import { getPaymentReceiptInvoices } from './paymentReceipt';
import { canActOnIssuedPoCheque, doorStepNotesText, formatPoChequeWithBank, formatPoChequesList, isPoCashPayment, isPoBankTransferPayment, poChequeDispositionLabel } from './poChequeDisplay';
import { poLineItems } from './poItems';
import MonthlyTargetProgressBar from './MonthlyTargetProgressBar';
import { MANAGER_ACCESS_OPTIONS } from './navConfig';

export function getRowDetailMeta(variant, row) {
  if (row == null || typeof row !== 'object') {
    return { title: 'Details', subtitle: null };
  }

  switch (variant) {
    case 'load': {
      const stockId = displayText(row.stockId);
      const parts = [row.date, row.vehicleNumber].filter(Boolean);
      return {
        title: 'Load details',
        subtitle: [stockId !== '—' ? stockId : null, ...parts].filter(Boolean).join(' · ') || null,
      };
    }
    case 'bill':
      return {
        title: 'Bill details',
        subtitle: [row.stockId, row.date, row.customerName].filter(Boolean).join(' · ') || null,
      };
    case 'customer':
      return {
        title: 'Customer details',
        subtitle: [row.location, row.contactNumber, row.email].filter(Boolean).join(' · ') || row.name || null,
      };
    case 'payment':
      return {
        title: row.cancelled ? 'Payment (cancelled)' : 'Payment details',
        subtitle: [row.date, row.customerName, row.billNumber ? `#${row.billNumber}` : null]
          .filter(Boolean)
          .join(' · ') || null,
      };
    case 'promotion':
      return {
        title: 'Promotion details',
        subtitle: [row.date, row.customerName, row.billNumber ? `#${row.billNumber}` : null]
          .filter(Boolean)
          .join(' · ') || null,
      };
    case 'promotionRule':
      return {
        title: 'Promotion rule',
        subtitle:
          [row.customerName, row.startDate && row.endDate ? `${row.startDate} – ${row.endDate}` : row.startDate || row.endDate]
            .filter(Boolean)
            .join(' · ') || null,
      };
    case 'unloadRequest':
      return {
        title:
          row.requestKind === 'billing'
            ? 'Billing price change'
            : row.priceChangeRequest && row.stockItemUnloadPriceEnabled
              ? 'Unload price change'
              : 'Unload request',
        subtitle: [row.date, row.customerName, row.driverName].filter(Boolean).join(' · ') || null,
      };
    case 'purchaseOrder':
      return {
        title: row.cancelled ? 'Purchase order (cancelled)' : 'Purchase order',
        subtitle:
          [
            row.poNumber,
            row.date,
            row.distributorName,
            formatPoChequesList(row.cheques),
          ]
            .filter((v) => v && v !== '—')
            .join(' · ') || null,
      };
    case 'quotation':
      return {
        title: 'Quotation',
        subtitle:
          [row.quotationNumber, row.date, row.customerName].filter(Boolean).join(' · ') || null,
      };
    case 'user':
      return {
        title: 'User details',
        subtitle: [row.name, row.role].filter(Boolean).join(' · ') || row.username || null,
      };
    case 'distributor':
      return {
        title: 'Supplier details',
        subtitle: [row.contact, row.email].filter(Boolean).join(' · ') || row.name || null,
      };
    case 'company':
      return {
        title: 'Company details',
        subtitle: [row.contact, row.email].filter(Boolean).join(' · ') || row.name || null,
      };
    case 'lorry':
      return {
        title: 'Lorry details',
        subtitle: row.number || null,
      };
    case 'transaction':
      return {
        title: 'Transaction details',
        subtitle: [row.date, row.type].filter(Boolean).join(' · ') || null,
      };
    case 'ledgerDay':
      return {
        title: 'Daily ledger',
        subtitle: row.date || null,
      };
    case 'overdueBill':
      return {
        title: row.isOpeningBalance ? 'Overdue opening balance' : 'Overdue bill',
        subtitle: row.customerName || null,
      };
    case 'overduePayment':
      return {
        title: row.isOpeningBalance ? 'Late opening balance' : 'Late settlement',
        subtitle: row.customerName || null,
      };
    case 'pendingBill':
      return {
        title: row.isReturnCheque
          ? 'Return cheque'
          : row.isOpeningBalance
            ? Number(row.daysOverdue) > 0
              ? 'Overdue opening balance'
              : 'Opening balance'
            : Number(row.daysOverdue) > 0
              ? 'Overdue bill'
              : 'Pending bill',
        subtitle: row.customerName || null,
      };
    case 'returnCheque':
      return {
        title: 'Return cheque',
        subtitle:
          [row.customerName, row.chequeNumber ? `#${row.chequeNumber}` : null, row.returnDate]
            .filter(Boolean)
            .join(' · ') || null,
      };
    case 'bankDaily':
      return {
        title: 'Daily bank summary',
        subtitle: row.date || null,
      };
    case 'bankCheque':
      return {
        title: 'Cheque details',
        subtitle: [row.chequeDate, row.customerName, row.billNumber !== '—' ? `#${row.billNumber}` : null]
          .filter(Boolean)
          .join(' · ') || null,
      };
    case 'companyCheque':
      return {
        title: 'Company cheque',
        subtitle: [row.chequeDate, row.chequeNumber ? `#${row.chequeNumber}` : null].filter(Boolean).join(' · ') || null,
      };
    case 'ownerCheque':
      return {
        title: 'Owner cheque',
        subtitle: [row.chequeDate, row.chequeNumber ? `#${row.chequeNumber}` : null].filter(Boolean).join(' · ') || null,
      };
    case 'poCheque':
      return {
        title: isPoBankTransferPayment(row) ? 'Bank transfer' : 'Issued cheque',
        subtitle:
          [
            row.chequeDate,
            row.accountLabel && row.chequeNumber
              ? `${row.accountLabel} · ${isPoBankTransferPayment(row) ? row.chequeNumber : `#${row.chequeNumber}`}`
              : row.chequeNumber
                ? isPoBankTransferPayment(row)
                  ? row.chequeNumber
                  : `#${row.chequeNumber}`
                : row.accountLabel,
            formatProductNameWithCode(row.product) || row.product,
          ]
            .filter(Boolean)
            .join(' · ') || null,
      };
    case 'incentive':
      return {
        title: 'Incentive details',
        subtitle: [row.stockId, row.brandLabel, row.date].filter((v) => v && v !== '—').join(' · ') || null,
      };
    default:
      return { title: 'Details', subtitle: null };
  }
}

export function RowDetailContent({ variant, row, onPoChequeAction = null }) {
  if (row == null || typeof row !== 'object') return null;

  switch (variant) {
    case 'load':
      return <LoadDetailContent row={row} />;
    case 'bill':
      return <BillDetailContent row={row} />;
    case 'customer':
      return <CustomerDetailContent row={row} />;
    case 'payment':
      return <PaymentDetailContent row={row} />;
    case 'promotion':
      return <PromotionDetailContent row={row} />;
    case 'promotionRule':
      return <PromotionRuleDetailContent row={row} />;
    case 'unloadRequest':
      return <UnloadRequestDetailContent row={row} />;
    case 'purchaseOrder':
      return <PurchaseOrderDetailContent row={row} onPoChequeAction={onPoChequeAction} />;
    case 'quotation':
      return <QuotationDetailContent row={row} />;
    case 'user':
      return <UserDetailContent row={row} />;
    case 'distributor':
      return <DistributorDetailContent row={row} />;
    case 'company':
      return <CompanyDetailContent row={row} />;
    case 'lorry':
      return <LorryDetailContent row={row} />;
    case 'transaction':
      return <TransactionDetailContent row={row} />;
    case 'ledgerDay':
      return <LedgerDayDetailContent row={row} />;
    case 'overdueBill':
      return <OverdueBillDetailContent row={row} />;
    case 'overduePayment':
      return <OverduePaymentDetailContent row={row} />;
    case 'pendingBill':
      return <PendingBillDetailContent row={row} />;
    case 'returnCheque':
      return <ReturnChequeDetailContent row={row} />;
    case 'bankDaily':
      return <BankDailyDetailContent row={row} />;
    case 'bankCheque':
      return <BankChequeDetailContent row={row} />;
    case 'companyCheque':
      return <CompanyChequeDetailContent row={row} />;
    case 'ownerCheque':
      return <OwnerChequeDetailContent row={row} />;
    case 'poCheque':
      return <PoChequeDetailContent row={row} />;
    case 'incentive':
      return <IncentiveDetailContent row={row} />;
    default:
      return null;
  }
}

function formatMoneyOrDash(n) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return formatMoney(n);
}

function ChipList({ label, items }) {
  const list = Array.isArray(items) ? items.map((v) => String(v ?? '').trim()).filter(Boolean) : [];
  return (
    <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      {list.length === 0 ? (
        <p className="mt-1 text-sm text-slate-400">—</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {list.map((item) => (
            <span
              key={item}
              className="rounded-lg bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80"
            >
              {item}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function DistributorDetailContent({ row }) {
  let locations = [];
  if (Array.isArray(row.locations) && row.locations.length > 0) {
    locations = row.locations;
  } else if (String(row.location ?? '').trim()) {
    locations = [row.location];
  }
  const products = Array.isArray(row.products) ? row.products : [];

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Name" value={displayText(row.name)} className="col-span-2" />
        <SummaryField label="Contact number" value={displayText(row.contact)} />
        <SummaryField label="Email" value={displayText(row.email)} valueClassName="break-all" />
      </SummaryGrid>
      <ChipList label="Locations" items={locations} />
      <ChipList label="Products" items={products} />
    </>
  );
}

function CompanyDetailContent({ row }) {
  const supplierNames = Array.isArray(row.supplierNames)
    ? row.supplierNames
    : Array.isArray(row.suppliers)
      ? row.suppliers.map((s) => s?.name)
      : [];

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Name" value={displayText(row.name)} className="col-span-2" />
        <SummaryField label="Contact number" value={displayText(row.contact)} />
        <SummaryField label="Email" value={displayText(row.email)} valueClassName="break-all" />
        <SummaryField label="Address" value={displayText(row.address)} className="col-span-2" />
      </SummaryGrid>
      <ChipList label="Suppliers" items={supplierNames.filter(Boolean)} />
    </>
  );
}

function LorryDetailContent({ row }) {
  return (
    <SummaryGrid>
      <SummaryField label="Lorry number" value={displayText(row.number)} className="col-span-2" valueClassName="font-semibold tabular-nums" />
      <SummaryField label="Note" value={displayText(row.note)} className="col-span-2" />
      <SummaryField label="Added" value={formatDateTime(row.createdAt)} />
      <SummaryField label="Updated" value={row.updatedAt ? formatDateTime(row.updatedAt) : '—'} />
    </SummaryGrid>
  );
}

function IncentiveDetailContent({ row }) {
  const { brands } = useBagProducts();
  const brand = brands.find((b) => b.key === row.brandKey);

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField label="Stock ID" value={displayText(row.stockId)} />
        <SummaryField label="Bag type" value={displayText(row.brandLabel)} />
        <SummaryField label="Door step" value={row.doorStep ? 'Yes' : 'No'} />
        <SummaryField label="Vehicle" value={displayText(row.vehicleNumber)} />
        <SummaryField label="Added by" value={displayText(row.addedBy)} />
        <SummaryField label="Bag amounts" value={Number(row.bags || 0).toLocaleString()} valueClassName="tabular-nums" />
        <SummaryField label="Total cost" value={formatMoney(row.totalCost)} valueClassName="tabular-nums" />
        <SummaryField label="Per bag cost" value={formatMoney(row.perBagCost)} valueClassName="tabular-nums" />
        <SummaryField label="Invoice number" value={displayText(row.invoiceNumber)} />
        <SummaryField label="Cheque number" value={displayText(row.chequeNumber)} />
        <SummaryField label="Converting date" value={displayText(row.convertingDate)} valueClassName="tabular-nums" />
        <SummaryField label="Transport cost" value={formatMoneyOrDash(row.transportCost)} valueClassName="tabular-nums" />
        <SummaryField label="Transport / bag" value={formatMoneyOrDash(row.transportPerBag)} valueClassName="tabular-nums" />
        <SummaryField label="Margin / bag" value={formatMoneyOrDash(row.margin)} valueClassName="tabular-nums" />
        <SummaryField
          label="Total load amount"
          value={formatMoney(row.totalLoadAmount)}
          className="col-span-2 bg-slate-100/80"
          valueClassName="tabular-nums"
        />
      </SummaryGrid>
      <div className="mt-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-violet-50 to-sky-50 px-4 py-4 ring-2 ring-indigo-200/50 shadow-sm shadow-indigo-100/40">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Unloading price</p>
        <p className="mt-2 text-2xl font-bold tabular-nums tracking-tight text-indigo-950">
          {formatMoneyOrDash(row.unloadingPrice)}
        </p>
        <p className="mt-1 text-xs text-indigo-800/70">
          {row.unloadingPrice != null
            ? 'Per bag · purchase cost + transport + margin'
            : 'Add bag cost on the load to calculate'}
        </p>
      </div>
      {brand && row.sourceLoad ? (
        <div className="mt-5">
          <BrandSections title="Brand on this load">
            <BrandSectionShell brand={brand} active>
              <dl className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-5">
                <BrandFieldCell brand={brand} lead label="Bags" value={row.bags} valueClassName="tabular-nums font-semibold" />
                <BrandFieldCell
                  brand={brand}
                  label="Cost"
                  value={formatAmount(row.totalCost)}
                  valueClassName="tabular-nums font-medium"
                />
                <BrandFieldCell brand={brand} label="Invoice" value={displayText(row.invoiceNumber)} valueClassName="text-slate-800" />
                <BrandFieldCell brand={brand} label="Cheque" value={displayText(row.chequeNumber)} valueClassName="text-slate-800" />
                <BrandFieldCell
                  brand={brand}
                  label="Converting date"
                  value={displayText(row.convertingDate)}
                  valueClassName="tabular-nums text-slate-800"
                />
              </dl>
            </BrandSectionShell>
          </BrandSections>
        </div>
      ) : null}
    </>
  );
}

function LoadDetailContent({ row }) {
  const { brands } = useBagProducts();
  const stockId = displayText(row.stockId);

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField label="Stock ID" value={stockId} />
        <SummaryField label="Vehicle" value={displayText(row.vehicleNumber)} />
        <SummaryField label="Added by" value={displayText(row.addedBy)} />
        <SummaryField
          label="Transport / bag"
          value={formatMoney(row.transportCostPerBag)}
          valueClassName="tabular-nums"
        />
        {Number(row.doorStockTransportCostPerBag) > 0 ? (
          <SummaryField
            label="Door step transport / bag"
            value={formatMoney(row.doorStockTransportCostPerBag)}
            valueClassName="tabular-nums"
          />
        ) : null}
        <SummaryField
          label="Margin / bag"
          value={formatMoney(row.marginPerBag ?? 70)}
          valueClassName="tabular-nums"
        />
        <SummaryField
          label="Total amount"
          value={formatMoney(row.totalAmount)}
          className="col-span-2 bg-indigo-50 ring-indigo-100"
        />
      </SummaryGrid>
      <BrandSections title="Cement by brand">
        {brands.map((b) => {
          const active = brandHasLoadActivity(row, b.key);
          const bags = Number(row[`${b.key}Bags`]) || 0;
          return (
            <BrandSectionShell key={b.key} brand={b} active={active} emptyText="No stock on this load">
              <dl className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-5">
                <BrandFieldCell brand={b} lead label="Bags" value={bags} valueClassName="tabular-nums font-semibold" />
                <BrandFieldCell
                  brand={b}
                  label="Cost"
                  value={formatAmount(row[`${b.key}Cost`])}
                  valueClassName="tabular-nums font-medium"
                />
                <BrandFieldCell brand={b} label="Invoice" value={displayText(row[`${b.key}Invoice`])} valueClassName="text-slate-800" />
                <BrandFieldCell brand={b} label="Cheque" value={displayText(row[`${b.key}Cheque`])} valueClassName="text-slate-800" />
                <BrandFieldCell
                  brand={b}
                  label="Converting date"
                  value={displayText(row[`${b.key}ConvertingDate`] || row.date)}
                  valueClassName="tabular-nums text-slate-800"
                />
              </dl>
            </BrandSectionShell>
          );
        })}
      </BrandSections>
    </>
  );
}

function BillDetailContent({ row }) {
  const { brands } = useBagProducts();
  const soldBrands = brands.filter((b) => (Number(row[`${b.key}Bags`]) || 0) > 0);
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Invoice #" value={displayText(row.invoiceNumber)} valueClassName="font-mono" />
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField label="Stock ID" value={displayText(row.stockId)} />
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        {String(row.customerId ?? '').trim() ? (
          <SummaryField label="Customer ID" value={String(row.customerId).trim()} valueClassName="font-mono" />
        ) : null}
        <SummaryField label="Entered by" value={displayText(row.enteredBy)} />
        <SummaryField
          label="Total bill"
          value={formatMoney(row.totalAmount)}
          className={
            Number(row.invoiceDiscount) > 0 ? '' : 'col-span-2 bg-indigo-50 ring-indigo-100'
          }
        />
        {Number(row.invoiceDiscount) > 0 ? (
          <>
            <SummaryField
              label="Invoice discount"
              value={formatMoney(row.invoiceDiscount)}
              valueClassName="tabular-nums font-semibold text-emerald-800"
            />
            <SummaryField
              label="Amount to pay"
              value={formatMoney(row.amountToPay)}
              className="col-span-2 bg-emerald-50 ring-emerald-100"
              valueClassName="tabular-nums font-semibold text-emerald-900"
            />
          </>
        ) : null}
      </SummaryGrid>
      {row.note ? <NoteBlock value={row.note} /> : null}
      <BrandSections title="Bags sold">
        {soldBrands.length === 0 ? (
          <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-400 ring-1 ring-slate-100">
            No bags on this bill
          </p>
        ) : (
          soldBrands.map((b) => {
            const bags = Number(row[`${b.key}Bags`]) || 0;
            return (
              <BrandSectionShell key={b.key} brand={b} active>
                <dl className="grid grid-cols-2 gap-px bg-slate-100">
                  <BrandFieldCell brand={b} lead label="Bags" value={bags} valueClassName="tabular-nums font-semibold" />
                  <BrandFieldCell
                    brand={b}
                    label="Price / bag"
                    value={formatMoney(row[`${b.key}UnitPrice`])}
                    valueClassName="tabular-nums font-medium"
                  />
                </dl>
              </BrandSectionShell>
            );
          })
        )}
      </BrandSections>
    </>
  );
}

function CustomerDetailContent({ row }) {
  const today = new Date().toISOString().slice(0, 10);
  const overpayment = Math.max(0, Number(row.overpaymentAmount) || 0);
  const amountToPay = Math.max(0, Number(row.remainingAmount) || 0);
  const overdue = amountToPay > 0 && Boolean(row.dueDate && row.dueDate < today);
  const settled = amountToPay === 0;

  return (
    <>
      <div className="mt-4 space-y-2">
        {settled ? (
          <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-800">
            Settled
          </span>
        ) : overdue ? (
          <span className="inline-flex rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-rose-800">
            Overdue
          </span>
        ) : amountToPay > 0 ? (
          <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-amber-900">
            Balance due
          </span>
        ) : null}
        {overpayment > 0 ? (
          <span className="ml-1 inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide text-emerald-800 ring-1 ring-emerald-100">
            Credit balance
          </span>
        ) : null}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="col-span-2 rounded-xl bg-indigo-50 px-3 py-2.5 ring-1 ring-indigo-100">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Amount to pay</p>
          <p
            className={`mt-1 text-lg font-bold tabular-nums ${
              overdue && amountToPay > 0 ? 'text-rose-800' : 'text-slate-900'
            }`}
          >
            {formatMoney(amountToPay)}
          </p>
        </div>
        {overpayment > 0 ? (
          <div className="col-span-2 rounded-xl bg-emerald-50/80 px-3 py-2.5 ring-1 ring-emerald-100">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Overpayment</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-900">{formatMoney(overpayment)}</p>
          </div>
        ) : null}
      </div>
      <SummaryGrid>
        <SummaryField label="Customer ID" value={displayText(row.id)} className="col-span-2" valueClassName="font-mono" />
        <SummaryField label="Customer" value={displayText(row.name)} className="col-span-2" />
        <SummaryField label="Collector" value={displayText(row.collectorName)} className="col-span-2" />
        <SummaryField label="Location" value={displayText(row.location)} />
        <SummaryField label="Contact" value={displayText(row.contactNumber)} />
        <SummaryField label="Email" value={displayText(row.email)} />
        <SummaryField label="Shop owner" value={displayText(row.ownerName)} />
        <SummaryField label="Owner birthday" value={displayText(row.ownerBirthday)} />
        <SummaryField
          label="Opening balance due date"
          value={displayText(row.dueDate)}
          valueClassName={overdue ? 'font-semibold text-rose-800' : ''}
        />
        <SummaryField
          label="Bill overdue days"
          value={row.overdueDays != null ? String(row.overdueDays) : '14'}
        />
        <SummaryField label="Added by" value={displayText(row.addedBy)} />
        <SummaryField label="Opening balance" value={formatMoney(row.pastBill)} className="col-span-2" />
      </SummaryGrid>
      {Number(row.monthlyTargetBags) > 0 ? (
        <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Monthly bag target</p>
          <MonthlyTargetProgressBar
            className="mt-2"
            sold={row.monthlyBagsSold}
            target={row.monthlyTargetBags}
            progressPct={row.monthlyTargetProgressPct}
            monthLabel={row.monthlyTargetMonth}
          />
        </div>
      ) : null}
      {row.id ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to={`/dashboard/customers/${encodeURIComponent(row.id)}`}
            className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            View account
          </Link>
          {canEditDetails() ? (
            <Link
              to={`/dashboard/customers/${encodeURIComponent(row.id)}?edit=1`}
              className="inline-flex flex-1 items-center justify-center rounded-xl bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 ring-1 ring-indigo-100 hover:bg-indigo-100"
            >
              Edit details
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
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

function PaymentDetailContent({ row }) {
  const cash = Math.max(0, Number(row.cashAmount) || 0);
  const cdm = cdmPortion(row);
  const onlineTransfer = onlineTransferPortion(row);
  const chequeLines = getPaymentCheques(row);
  const cdmDeposits = getPaymentCdmDeposits(row);
  const onlineTransfers = getPaymentOnlineTransfers(row);
  const receiptInvoices = getPaymentReceiptInvoices(row);

  return (
    <>
      {row.cancelled ? (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800 ring-1 ring-rose-100">
          Cancelled{row.cancelledBy ? ` by ${row.cancelledBy}` : ''}
          {row.cancelledAt ? ` · ${formatDateTime(row.cancelledAt)}` : ''}
        </p>
      ) : null}
      <SummaryGrid>
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField
          label="Receipt #"
          value={displayText(row.billNumber)}
          valueClassName={row.cancelled ? 'font-mono line-through text-slate-400' : 'font-mono'}
        />
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        {String(row.customerId ?? '').trim() ? (
          <SummaryField label="Customer ID" value={String(row.customerId).trim()} valueClassName="font-mono" />
        ) : null}
        <SummaryField label="Recorded by" value={displayText(row.recordedBy)} />
        {row.outsideOpenHours ? (
          <SummaryField
            label="Marked at"
            value={
              row.recordedTime
                ? `${row.recordedTime}${
                    row.openHoursStart && row.openHoursEnd
                      ? ` · open ${row.openHoursStart}–${row.openHoursEnd}`
                      : ''
                  }`
                : 'Outside open hours'
            }
            valueClassName="text-amber-800"
          />
        ) : null}
        {row.requiresApproval ? (
          <SummaryField
            label="Approval"
            value={
              String(row.approvalStatus ?? 'pending').trim().toLowerCase() === 'approved'
                ? 'Approved'
                : String(row.approvalStatus ?? 'pending').trim().toLowerCase() === 'rejected'
                  ? 'Rejected'
                  : row.outsideOpenHours
                    ? 'Pending admin approval'
                    : 'Pending manager approval'
            }
            valueClassName={
              String(row.approvalStatus ?? 'pending').trim().toLowerCase() === 'approved'
                ? 'text-emerald-800'
                : String(row.approvalStatus ?? 'pending').trim().toLowerCase() === 'rejected'
                  ? 'text-rose-800'
                  : 'text-amber-800'
            }
          />
        ) : null}
        {cash > 0 ? (
          <SummaryField label="Cash" value={formatMoney(cash)} valueClassName="tabular-nums text-emerald-800" />
        ) : null}
        {cdm > 0 ? (
          <SummaryField
            label={cdmDeposits.length > 1 ? 'CDM deposits' : 'CDM deposit'}
            value={formatMoney(cdm)}
            valueClassName="tabular-nums text-sky-800"
          />
        ) : null}
        {onlineTransfer > 0 ? (
          <SummaryField
            label={onlineTransfers.length > 1 ? 'Online transfers' : 'Online transfer'}
            value={formatMoney(onlineTransfer)}
            valueClassName="tabular-nums text-sky-800"
          />
        ) : null}
        <SummaryField
          label="Amount received"
          value={`−${formatMoney(row.amount)}`}
          className="col-span-2 bg-emerald-50 ring-emerald-100"
          valueClassName="font-semibold text-emerald-800 tabular-nums"
        />
      </SummaryGrid>
      {cdmDeposits.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            CDM deposit{cdmDeposits.length > 1 ? 's' : ''}
          </p>
          {cdmDeposits.map((d, i) => (
            <div
              key={d.id || i}
              className="rounded-xl bg-sky-50/80 px-3 py-2.5 text-sm ring-1 ring-sky-100"
            >
              <p className="font-semibold tabular-nums text-sky-900">{formatMoney(d.amount)}</p>
              <p className="mt-1 text-xs text-slate-600">
                #{d.cdmNumber || '—'}
                {d.cdmDate ? ` · ${d.cdmDate}` : ''}
                {d.bankAccount || d.bankAccountId
                  ? ` · ${bankAccountSnapLabel(d.bankAccount, d.bankAccountId)}`
                  : ''}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {onlineTransfers.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Online transfer{onlineTransfers.length > 1 ? 's' : ''}
          </p>
          {onlineTransfers.map((t, i) => (
            <div
              key={t.id || i}
              className="rounded-xl bg-teal-50/80 px-3 py-2.5 text-sm ring-1 ring-teal-100"
            >
              <p className="font-semibold tabular-nums text-teal-900">{formatMoney(t.amount)}</p>
              <p className="mt-1 text-xs text-slate-600">
                {t.reference || '—'}
                {t.transferDate ? ` · ${t.transferDate}` : ''}
                {t.bankAccount || t.bankAccountId
                  ? ` · ${bankAccountSnapLabel(t.bankAccount, t.bankAccountId)}`
                  : ''}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {chequeLines.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Cheque{chequeLines.length > 1 ? 's' : ''}
          </p>
          {chequeLines.map((c, i) => (
            <div
              key={c.id || i}
              className="rounded-xl bg-violet-50/80 px-3 py-2.5 text-sm ring-1 ring-violet-100"
            >
              <p className="font-semibold tabular-nums text-violet-900">{formatMoney(c.amount)}</p>
              <p className="mt-1 text-xs text-slate-600">
                #{c.chequeNumber || '—'} · {c.chequeDate || '—'}
                {c.chequeDeposited ? ' · Deposited' : ''}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {row.note ? <NoteBlock value={row.note} /> : null}
      {receiptInvoices.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Settled / affecting invoices
          </p>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {receiptInvoices.map((inv, i) => {
              const title =
                inv.invoiceNumber && inv.invoiceNumber.toLowerCase() === 'opening'
                  ? 'Opening balance'
                  : inv.invoiceNumber
                    ? `Invoice ${inv.invoiceNumber}`
                    : inv.details || 'Invoice';
              const status = inv.taggedOnly ? null : inv.settled ? 'Settled' : inv.appliedAmount > 0 ? 'Part' : null;
              return (
                <li
                  key={inv.billId || i}
                  className={`rounded-lg px-3 py-2 ring-1 tabular-nums ${
                    inv.settled
                      ? 'bg-emerald-50/80 ring-emerald-100'
                      : 'bg-slate-50 ring-slate-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">{title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[inv.date || null, inv.details && inv.details !== title ? inv.details : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="text-right">
                      {inv.appliedAmount > 0 ? (
                        <p className="font-semibold text-emerald-900">{formatMoney(inv.appliedAmount)}</p>
                      ) : inv.billTotal > 0 ? (
                        <p className="font-medium text-slate-900">{formatMoney(inv.billTotal)}</p>
                      ) : null}
                      {status ? (
                        <p
                          className={`mt-0.5 text-[11px] font-bold uppercase tracking-wide ${
                            inv.settled ? 'text-emerald-800' : 'text-amber-800'
                          }`}
                        >
                          {status}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  {!inv.taggedOnly && inv.billTotal > 0 ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Invoice {formatMoney(inv.billTotal)}
                      {!inv.settled && inv.remainingAfter != null && inv.remainingAfter > 0.009
                        ? ` · remaining ${formatMoney(inv.remainingAfter)}`
                        : ''}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function PromotionDetailContent({ row }) {
  const { brands } = useBagProducts();
  const type = String(row?.type ?? '').trim();
  const promoKind =
    type === 'invoice_discount'
      ? 'Invoice discount'
      : type === 'target_promotion'
        ? 'Target promotion'
        : type === 'rule_cashback'
          ? 'Cashback'
          : 'Free bag issue';
  const totalBags = brands.reduce((sum, b) => sum + (Number(row[`${b.key}Bags`]) || 0), 0);
  const amount = Number(row.discountAmount) || 0;

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Type" value={promoKind} />
        <SummaryField label="Date" value={displayText(row.date)} />
        {type === 'target_promotion' ? (
          <SummaryField
            label="Credit note"
            value={displayText(row.creditNoteNumber)}
            valueClassName="font-mono"
          />
        ) : (
          <SummaryField
            label="Bill / Invoice"
            value={row.invoiceNumber || (row.billNumber ? `#${row.billNumber}` : '—')}
            valueClassName="font-mono"
          />
        )}
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        {String(row.customerId ?? '').trim() ? (
          <SummaryField label="Customer ID" value={String(row.customerId).trim()} valueClassName="font-mono" />
        ) : null}
        <SummaryField label="Recorded by" value={displayText(row.enteredBy || row.addedBy)} />
        {amount > 0 ? (
          <SummaryField
            label="Amount"
            value={new Intl.NumberFormat(undefined, { style: 'currency', currency: 'LKR' }).format(amount)}
            className="col-span-2 bg-emerald-50 ring-emerald-100"
            valueClassName="tabular-nums font-semibold text-emerald-900"
          />
        ) : (
          <SummaryField
            label="Total free bags"
            value={totalBags}
            className="col-span-2 bg-indigo-50 ring-indigo-100"
            valueClassName="tabular-nums font-semibold text-indigo-900"
          />
        )}
      </SummaryGrid>
      {row.reason ? <NoteBlock label="Reason" value={row.reason} /> : null}
      {type === 'invoice_discount' && row.discountMode ? (
        <NoteBlock
          label="Discount"
          value={
            row.discountMode === 'per_bag'
              ? `${row.discountValue} LKR per bag`
              : `${row.discountValue} LKR for whole invoice`
          }
        />
      ) : null}
      {type === 'rule_cashback' && Array.isArray(row.cashbackLines) && row.cashbackLines.length > 0 ? (
        <BrandSections title="Cashback by product">
          {row.cashbackLines.map((line) => {
            const brand = brands.find((b) => b.key === line.key);
            const label = brand ? formatBrandLabel(brand) || brand.label : line.key;
            return (
              <div key={line.key} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-1 text-sm tabular-nums text-slate-800">
                  {Number(line.bags || 0).toLocaleString()} bags × {formatMoney(line.rate)} ={' '}
                  <span className="font-semibold text-emerald-900">{formatMoney(line.amount)}</span>
                </p>
              </div>
            );
          })}
        </BrandSections>
      ) : null}
      {type === 'free_bags' || !type ? (
        <BrandSections title="Free bags by brand">
          {brands.map((b) => {
            const bags = Number(row[`${b.key}Bags`]) || 0;
            const active = brandHasBags(row, b.key);
            return (
              <BrandSectionShell key={b.key} brand={b} active={active} emptyText="No free bags for this brand">
                <dl className="grid grid-cols-1 gap-px bg-slate-100">
                  <BrandFieldCell brand={b} lead label="Free bags" value={bags} valueClassName="tabular-nums font-semibold text-indigo-900" />
                </dl>
              </BrandSectionShell>
            );
          })}
        </BrandSections>
      ) : null}
    </>
  );
}

function PromotionRuleDetailContent({ row }) {
  const { brands } = useBagProducts();
  const stored = row?.cashbacks && typeof row.cashbacks === 'object' ? row.cashbacks : {};
  const seen = new Set(brands.map((b) => b.key));
  const extraKeys = Object.keys(stored).filter((key) => !seen.has(key) && (Number(stored[key]) || 0) > 0);
  const total = [...brands.map((b) => Number(stored[b.key]) || 0), ...extraKeys.map((key) => Number(stored[key]) || 0)].reduce(
    (s, n) => s + n,
    0,
  );

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        {String(row.customerId ?? '').trim() ? (
          <SummaryField label="Customer ID" value={String(row.customerId).trim()} valueClassName="font-mono" />
        ) : null}
        <SummaryField label="Start date" value={displayText(row.startDate)} valueClassName="tabular-nums" />
        <SummaryField label="End date" value={displayText(row.endDate)} valueClassName="tabular-nums" />
        <SummaryField label="Recorded by" value={displayText(row.enteredBy || row.updatedBy)} />
        <SummaryField
          label="Total cashback"
          value={formatMoney(total)}
          className="col-span-2 bg-emerald-50 ring-emerald-100"
          valueClassName="tabular-nums font-semibold text-emerald-900"
        />
      </SummaryGrid>
      <BrandSections title="Cashback by product">
        {brands.map((b) => {
          const amount = Number(stored[b.key]) || 0;
          const active = amount > 0;
          return (
            <BrandSectionShell key={b.key} brand={b} active={active} emptyText="No cashback for this product">
              <dl className="grid grid-cols-1 gap-px bg-slate-100">
                <BrandFieldCell
                  brand={b}
                  lead
                  label="Cashback"
                  value={formatMoney(amount)}
                  valueClassName="tabular-nums font-semibold text-emerald-900"
                />
              </dl>
            </BrandSectionShell>
          );
        })}
        {extraKeys.map((key) => {
          const amount = Number(stored[key]) || 0;
          return (
            <div key={key} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{key}</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-emerald-900">{formatMoney(amount)}</p>
            </div>
          );
        })}
      </BrandSections>
    </>
  );
}

function UnloadRequestDetailContent({ row }) {
  const { brands } = useBagProducts();
  const totalBags = brands.reduce((sum, b) => sum + (Number(row[`${b.key}Bags`]) || 0), 0);
  const status = displayText(row.status || 'pending');

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField
          label="Type"
          value={
            row.requestKind === 'billing'
              ? 'Billing price change'
              : row.priceChangeRequest && row.stockItemUnloadPriceEnabled
                ? 'Unload price change'
                : 'Unload'
          }
        />
        <SummaryField label="Status" value={status} valueClassName="capitalize" />
        <SummaryField label="Shop" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        {row.requestKind === 'billing' ? (
          <SummaryField label="Invoice" value={displayText(row.invoiceNumber)} />
        ) : (
          <SummaryField label="Driver" value={displayText(row.driverName)} />
        )}
        {row.requestKind === 'billing' ? (
          <SummaryField label="Entered by" value={displayText(row.enteredBy)} />
        ) : (
          <SummaryField label="Lorry" value={displayText(row.vehicleNumber)} />
        )}
        <SummaryField label="Submitted" value={formatDateTime(row.createdAt)} className="col-span-2 sm:col-span-1" />
        <SummaryField
          label="Total bags"
          value={totalBags}
          className="col-span-2 bg-emerald-50 ring-emerald-100"
          valueClassName="tabular-nums font-semibold text-emerald-900"
        />
        <SummaryField
          label="Amount"
          value={formatMoneyOrDash(row.totalAmount)}
          className="col-span-2"
          valueClassName="tabular-nums font-semibold text-slate-900"
        />
      </SummaryGrid>
      {row.note ? (
        <NoteBlock label={row.requestKind === 'billing' ? 'Note' : 'Driver note'} value={row.note} />
      ) : null}
      <BrandSections title="Bags by brand">
        {brands.map((b) => {
          const bags = Number(row[`${b.key}Bags`]) || 0;
          const unit = Number(row[`${b.key}UnitPrice`]);
          const line = Number(row[`${b.key}Line`]);
          const unloadPrice = Number(row.stockUnloadPrices?.[`${b.key}UnitPrice`]);
          const active = brandHasBags(row, b.key);
          return (
            <BrandSectionShell key={b.key} brand={b} active={active} emptyText="No bags for this brand">
              <dl className="grid grid-cols-1 gap-px bg-slate-100">
                <BrandFieldCell brand={b} lead label="Bags" value={bags} valueClassName="tabular-nums font-semibold text-slate-900" />
                {active ? (
                  <>
                    {row.requestKind === 'billing' && Number.isFinite(unloadPrice) && unloadPrice > 0 ? (
                      <BrandFieldCell
                        brand={b}
                        label="Unload price"
                        value={formatMoneyOrDash(unloadPrice)}
                        valueClassName="tabular-nums"
                      />
                    ) : null}
                    <BrandFieldCell
                      brand={b}
                      label="Unit price"
                      value={Number.isFinite(unit) && unit > 0 ? formatMoneyOrDash(unit) : '—'}
                      valueClassName="tabular-nums"
                    />
                    <BrandFieldCell
                      brand={b}
                      label="Line total"
                      value={Number.isFinite(line) && line > 0 ? formatMoneyOrDash(line) : '—'}
                      valueClassName="tabular-nums"
                    />
                  </>
                ) : null}
              </dl>
            </BrandSectionShell>
          );
        })}
      </BrandSections>
    </>
  );
}

function poChequeStatusLabel(chequeDate, paymentType) {
  const d = String(chequeDate ?? '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (String(paymentType ?? '').trim().toLowerCase() === 'bank_transfer') {
    return d <= today ? 'Deducted from bank account' : 'Pending (deducted on transfer date)';
  }
  return d <= today ? 'Deducted from bank balance' : 'Pending (cash out on converting date)';
}

function QuotationDetailContent({ row }) {
  const items = Array.isArray(row.items) ? row.items : [];
  const conditions = row.conditions && typeof row.conditions === 'object' ? row.conditions : {};
  const total =
    Number(row.totalAmount) ||
    items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);

  return (
    <>
      <SummaryGrid>
        <SummaryField
          label="Quotation number"
          value={displayText(row.quotationNumber)}
          valueClassName="font-mono font-semibold"
        />
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2" />
        <SummaryField
          label="Total amount"
          value={formatMoney(total)}
          className="col-span-2 bg-indigo-50 ring-indigo-100"
          valueClassName="tabular-nums font-semibold text-indigo-900"
        />
        <SummaryField label="Valid until" value={displayText(conditions.validUntil)} />
        <SummaryField label="Created by" value={displayText(row.recordedBy || row.createdBy)} />
        <SummaryField label="Created" value={formatDateTime(row.createdAt)} />
        {row.updatedAt ? <SummaryField label="Updated" value={formatDateTime(row.updatedAt)} /> : null}
      </SummaryGrid>

      {items.length > 0 ? (
        <div className="mt-4 overflow-x-auto rounded-xl ring-1 ring-slate-100">
          <p className="bg-slate-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            Items
          </p>
          <table className="min-w-full text-left text-sm">
            <thead className="bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Per item cost</th>
                <th className="px-3 py-2 text-right">Line total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item, idx) => (
                <tr key={`${item.product}-${idx}`}>
                  <td className="px-3 py-2 text-slate-800">
                    {displayText(item.product)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {Number(item.quantity) || 0}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatMoney(item.unitCost)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-900">
                    {formatMoney(item.lineTotal ?? (Number(item.quantity) || 0) * (Number(item.unitCost) || 0))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="mt-4 rounded-xl bg-slate-50 px-3 py-3 ring-1 ring-slate-100">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Conditions</p>
        <dl className="mt-2 space-y-2 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Payment terms</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">
              {displayText(conditions.paymentTerms)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Delivery terms</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-slate-800">
              {displayText(conditions.deliveryTerms)}
            </dd>
          </div>
          <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-600">
            {conditions.pricesSubjectToChange ? (
              <span className="rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-200">
                Prices subject to change
              </span>
            ) : null}
            {conditions.stockAvailability ? (
              <span className="rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-200">
                Stock availability
              </span>
            ) : null}
            {conditions.quotationNotOrder ? (
              <span className="rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-200">
                Offer only (not an order)
              </span>
            ) : null}
            {conditions.vatAlsoAdded ? (
              <span className="rounded-full bg-white px-2 py-0.5 ring-1 ring-slate-200">
                VAT also added for this bill
              </span>
            ) : null}
          </div>
        </dl>
      </div>

      {row.note ? <NoteBlock note={row.note} /> : null}
    </>
  );
}

function PurchaseOrderDetailContent({ row, onPoChequeAction = null }) {
  const cheques = Array.isArray(row.cheques) ? row.cheques : [];
  const lineItems =
    Array.isArray(row.batchItems) && row.batchItems.length > 0 ? row.batchItems : poLineItems(row);
  const batchItems = lineItems.length > 1 ? lineItems : null;
  const single = lineItems[0];
  const itemsTotal = lineItems.reduce((sum, item) => sum + (Number(item.lineTotal ?? item.totalAmount) || 0), 0)
    || Number(row.lineTotal ?? row.totalAmount)
    || 0;

  return (
    <>
      {row.cancelled ? (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800 ring-1 ring-rose-100">
          Cancelled{row.cancelledBy ? ` by ${row.cancelledBy}` : ''}
          {row.cancelledAt ? ` · ${formatDateTime(row.cancelledAt)}` : ''}
        </p>
      ) : null}
      <SummaryGrid>
        <SummaryField label="PO number" value={displayText(row.poNumber)} valueClassName="font-mono font-semibold" />
        <SummaryField label="Date" value={displayText(row.date)} />
        <SummaryField label="Distributor" value={displayText(row.distributorName)} className="col-span-2" />
        <SummaryField
          label="Distribution location"
          value={displayText(row.distributionLocation)}
          className="col-span-2"
        />
        {batchItems ? null : (
          <>
            <SummaryField label="Product" value={displayText(formatProductNameWithCode(single?.product) || single?.product || row.product)} className="col-span-2" />
            <SummaryField
              label="Amount"
              value={Number(single?.quantity ?? row.quantity) || 0}
              valueClassName="tabular-nums"
            />
            <SummaryField
              label="Invoice price / unit"
              value={formatMoney(single?.unitPrice ?? row.unitPrice)}
              valueClassName="tabular-nums"
            />
          </>
        )}
        <SummaryField
          label="Total invoice amount"
          value={formatMoney(itemsTotal)}
          className="col-span-2 bg-indigo-50 ring-indigo-100"
          valueClassName="tabular-nums font-semibold text-indigo-900"
        />
        <SummaryField label="Lorry" value={displayText(row.vehicleNumber)} />
        <SummaryField label="Driver" value={displayText(row.driverName)} />
        <SummaryField
          label="Cheque mode"
          value={
            row.chequeMode === 'perProduct'
              ? 'Per product'
              : row.chequeMode === 'shared'
                ? 'Whole order'
                : '—'
          }
        />
        <SummaryField label="Created by" value={displayText(row.createdBy)} />
        <SummaryField label="Created" value={formatDateTime(row.createdAt)} />
      </SummaryGrid>
      {batchItems ? (
        <div className="mt-4 overflow-x-auto rounded-xl ring-1 ring-slate-100">
          <p className="bg-slate-50 px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            Products
          </p>
          <table className="min-w-full text-left text-sm">
            <thead className="bg-white text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2 text-right">Amount</th>
                <th className="px-3 py-2 text-right">Invoice price / unit</th>
                <th className="px-3 py-2 text-right">Line total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batchItems.map((item, idx) => (
                <tr key={item.id || `${item.product}-${idx}`}>
                  <td className="px-3 py-2 text-slate-800">
                    {displayText(formatProductNameWithCode(item.product) || item.product)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {Number(item.quantity) || 0}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                    {formatMoney(item.unitPrice)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-900">
                    {formatMoney(item.lineTotal ?? item.totalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {row.doorStock || String(row.notes ?? '').trim() ? (
        <NoteBlock label="Notes" value={doorStepNotesText(row) || 'Door step'} />
      ) : null}
      {cheques.length > 0 ? (
        <div className="mt-4 space-y-2">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Payments</p>
          {cheques.map((c, i) => (
            <div
              key={`${c.paymentType || 'chq'}-${c.chequeNumber || 'cash'}-${i}`}
              className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-100"
            >
              <p className="text-sm font-medium text-slate-900">{formatPoChequeWithBank(c)}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {isPoCashPayment(c) ? (
                  <>
                    Paid in cash on {displayText(row.date)}
                    {c.amount != null && Number(c.amount) > 0 ? ` · ${formatMoney(c.amount)}` : ''}
                  </>
                ) : isPoBankTransferPayment(c) ? (
                  <>
                    Transfer date {displayText(c.chequeDate)}
                    {c.amount != null && Number(c.amount) > 0 ? ` · ${formatMoney(c.amount)}` : ''}
                  </>
                ) : (
                  <>
                    Converting date {displayText(c.chequeDate)}
                    {c.amount != null && Number(c.amount) > 0 ? ` · ${formatMoney(c.amount)}` : ''}
                  </>
                )}
              </p>
              {poChequeDispositionLabel(c) ? (
                <p className="mt-1 text-xs font-medium text-amber-800">{poChequeDispositionLabel(c)}</p>
              ) : !isPoCashPayment(c) && poChequeStatusLabel(c.chequeDate, c.paymentType) && (c.bankAccountId || c.amount) ? (
                <p
                  className={`mt-1 text-xs font-medium ${
                    String(c.chequeDate ?? '').slice(0, 10) <=
                    `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`
                      ? 'text-emerald-800'
                      : 'text-amber-800'
                  }`}
                >
                  {poChequeStatusLabel(c.chequeDate, c.paymentType)}
                </p>
              ) : null}
              {onPoChequeAction && canActOnIssuedPoCheque(c) ? (
                <button
                  type="button"
                  onClick={() =>
                    onPoChequeAction({
                      poId: row.id,
                      poNumber: row.poNumber,
                      product:
                        (Array.isArray(row.batchItems) && row.batchItems.length > 0
                          ? row.batchItems
                          : poLineItems(row)
                        )
                          .map((item) => item.product)
                          .filter(Boolean)
                          .join(', ') || row.product,
                      distributorName: row.distributorName,
                      chequeNumber: c.chequeNumber,
                      chequeDate: String(c.chequeDate ?? '').slice(0, 10),
                      bankAccountId: c.bankAccountId,
                      amount: c.amount,
                      bankLabel: formatPoChequeWithBank(c),
                    })
                  }
                  className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  Return cheque
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-400">No payments recorded on this PO.</p>
      )}
    </>
  );
}

function UserDetailContent({ row }) {
  const isDriver = String(row.role || '').toLowerCase() === 'driver';
  const isManager = String(row.role || '').toLowerCase() === 'manager';
  const accessLabels = Array.isArray(row.access)
    ? row.access
        .map((key) => MANAGER_ACCESS_OPTIONS.find((o) => o.key === key)?.label || key)
        .filter(Boolean)
    : [];
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Name" value={displayText(row.name || row.username)} className="col-span-2" />
        <SummaryField label="Role" value={displayText(row.role)} />
        <SummaryField label="Contact" value={displayText(row.contact)} />
        <SummaryField label="NIC" value={displayText(row.nic)} className="col-span-2" valueClassName="font-mono" />
        {isDriver ? (
          <SummaryField
            label="Driver license"
            value={displayText(row.driverLicense)}
            className="col-span-2"
            valueClassName="font-mono"
          />
        ) : null}
        <SummaryField label="Added" value={formatDateTime(row.createdAt)} />
        <SummaryField label="Created by" value={displayText(row.createdBy)} />
      </SummaryGrid>
      {isManager ? <ChipList label="Dashboard access" items={accessLabels} /> : null}
    </>
  );
}

function TransactionDetailContent({ row }) {
  const isCredit = row.direction === 'credit';
  const amountClass = `tabular-nums font-semibold ${isCredit ? 'text-emerald-800' : 'text-slate-900'}`;
  const fields = [
    { label: 'Date', value: displayText(row.date) },
    { label: 'Type', value: displayText(row.type) },
    {
      label: 'Amount',
      value: isCredit ? `−${formatMoney(row.amount)}` : formatMoney(row.amount),
      valueClassName: amountClass,
    },
    { label: 'Details', value: displayText(row.details) },
  ];

  return (
    <div className="mt-4 overflow-auto">
      <table className="w-full data-table border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            <th className="border-b border-slate-200 px-3 py-2">Field</th>
            <th className="border-b border-slate-200 px-3 py-2">Value</th>
          </tr>
        </thead>
        <tbody className="text-slate-800">
          {fields.map((field) => (
            <tr key={field.label}>
              <td className="border-b border-slate-100 px-3 py-2 font-medium text-slate-500">{field.label}</td>
              <td className={`border-b border-slate-100 px-3 py-2 ${field.valueClassName || ''}`}>
                {field.value}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LedgerDayDetailContent({ row }) {
  const { brands } = useBagProducts();
  return (
    <BrandSections title="Stock movement by brand">
      {brands.map((b) => {
        const cell = row.brands?.[b.key] || { start: 0, in: 0, out: 0, end: 0 };
        const active = cell.start > 0 || cell.in > 0 || cell.out > 0 || cell.end > 0;
        return (
          <BrandSectionShell key={b.key} brand={b} active={active} emptyText="No movement for this brand">
            <dl className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4">
              <BrandFieldCell brand={b} lead label="Start" value={cell.start} valueClassName="tabular-nums" />
              <BrandFieldCell brand={b} label="In" value={cell.in} valueClassName="tabular-nums text-emerald-800" />
              <BrandFieldCell brand={b} label="Out" value={cell.out} valueClassName="tabular-nums text-amber-900" />
              <BrandFieldCell brand={b} label="End" value={cell.end} valueClassName="tabular-nums font-semibold" />
            </dl>
          </BrandSectionShell>
        );
      })}
    </BrandSections>
  );
}

function daysFromBillDateForRow(row) {
  if (row?.daysFromBillDate != null && row.daysFromBillDate !== '') return row.daysFromBillDate;
  const billDate = row?.billDate;
  if (!billDate || !/^\d{4}-\d{2}-\d{2}$/.test(billDate)) return null;
  const [y, m, d] = billDate.split('-').map(Number);
  const bill = new Date(y, m - 1, d);
  const today = new Date();
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.max(0, Math.round((todayMid - bill) / (24 * 60 * 60 * 1000)));
}

function OverduePaymentDetailContent({ row }) {
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2" />
        <SummaryField label="Payment date" value={displayText(row.paymentDate)} />
        <SummaryField label="Settled date" value={displayText(row.settledDate)} />
        <SummaryField label="Bill date" value={displayText(row.billDate)} />
        <SummaryField label="Credit due date" value={displayText(row.dueDate)} />
        <SummaryField
          label="Days to settle"
          value={row.daysToSettle ?? '—'}
          valueClassName="tabular-nums"
        />
        <SummaryField
          label="Overdue days"
          value={row.daysPastCredit ?? '—'}
          valueClassName="font-semibold text-rose-700 tabular-nums"
        />
        <SummaryField
          label="Credit days"
          value={row.settlementDays ?? '—'}
          valueClassName="tabular-nums"
        />
        <SummaryField
          label="Amount"
          value={formatMoney(row.amount)}
          className="col-span-2 bg-amber-50 ring-amber-100"
          valueClassName="font-semibold tabular-nums"
        />
      </SummaryGrid>
      {row.description ? <NoteBlock label="Description" value={row.description} /> : null}
    </>
  );
}

function OverdueBillDetailContent({ row }) {
  const daysFromBillDate = daysFromBillDateForRow(row);

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2" />
        <SummaryField label="Invoice #" value={displayText(row.invoiceNumber)} />
        <SummaryField label="Bill date" value={displayText(row.billDate)} />
        <SummaryField label="Due date" value={displayText(row.dueDate)} />
        <SummaryField
          label="Days overdue"
          value={row.daysOverdue ?? '—'}
          valueClassName="font-semibold text-rose-700 tabular-nums"
        />
        <SummaryField
          label="Days from bill date"
          value={daysFromBillDate ?? '—'}
          valueClassName="tabular-nums"
        />
        <SummaryField label="Bill amount" value={formatMoney(row.billTotal)} />
        <SummaryField
          label="Pending amount from bill"
          value={formatMoney(row.outstandingAmount)}
          className="col-span-2 bg-rose-50 ring-rose-100"
          valueClassName="font-semibold text-rose-800 tabular-nums"
        />
      </SummaryGrid>
      {row.details ? <NoteBlock label="Bill details" value={row.details} /> : null}
    </>
  );
}

function PendingBillDetailContent({ row }) {
  const daysFromBillDate = daysFromBillDateForRow(row);
  const overdue = Number(row.daysOverdue) > 0;
  const outstandingTone = overdue
    ? 'col-span-2 bg-rose-50 ring-rose-100'
    : 'col-span-2 bg-amber-50 ring-amber-100';
  const outstandingValueTone = overdue
    ? 'font-semibold text-rose-800 tabular-nums'
    : 'font-semibold text-amber-900 tabular-nums';

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2" />
        <SummaryField label="Invoice #" value={displayText(row.invoiceNumber)} />
        <SummaryField label="Bill date" value={displayText(row.billDate)} />
        <SummaryField label="Due date" value={displayText(row.dueDate)} />
        {overdue ? (
          <SummaryField
            label="Days overdue"
            value={row.daysOverdue ?? '—'}
            valueClassName="font-semibold text-rose-700 tabular-nums"
          />
        ) : (
          <SummaryField
            label="Days until due"
            value={row.daysLeftUntilDue ?? 0}
            valueClassName="font-semibold text-amber-800 tabular-nums"
          />
        )}
        <SummaryField
          label="Days from bill date"
          value={daysFromBillDate ?? '—'}
          valueClassName="tabular-nums"
        />
        <SummaryField label="Bill amount" value={formatMoney(row.billTotal)} />
        <SummaryField
          label="Pending amount from bill"
          value={formatMoney(row.outstandingAmount)}
          className={outstandingTone}
          valueClassName={outstandingValueTone}
        />
      </SummaryGrid>
      {row.details ? <NoteBlock label="Bill details" value={row.details} /> : null}
    </>
  );
}

function ReturnChequeDetailContent({ row }) {
  const settled = Boolean(row.settled);
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Shop" value={displayText(row.customerName)} className="col-span-2" />
        <SummaryField label="Return date" value={displayText(row.returnDate)} />
        <SummaryField label="Cheque date" value={displayText(row.chequeDate)} />
        <SummaryField
          label="Cheque #"
          value={row.chequeNumber ? `#${row.chequeNumber}` : '—'}
          valueClassName="font-mono"
        />
        <SummaryField label="Bank" value={displayText(row.chequeBank)} />
        <SummaryField label="Receipt" value={displayText(row.receiptNumber)} />
        <SummaryField label="Payment date" value={displayText(row.paymentDate)} />
        <SummaryField label="Returned by" value={displayText(row.returnedBy)} />
        <SummaryField
          label="Days since return"
          value={row.daysFromReturn != null ? row.daysFromReturn : '—'}
          valueClassName="tabular-nums"
        />
        <SummaryField
          label="Face amount"
          value={formatMoney(row.amount)}
          valueClassName="font-semibold tabular-nums"
        />
        <SummaryField label="Paid" value={formatMoney(row.paidAmount)} valueClassName="tabular-nums" />
        <SummaryField
          label="Outstanding"
          value={formatMoney(row.outstandingAmount)}
          className="col-span-2 bg-rose-50 ring-rose-100"
          valueClassName="font-semibold tabular-nums text-rose-900"
        />
        <SummaryField
          label="Status"
          value={
            settled
              ? row.settledDate
                ? `Settled · ${row.settledDate}`
                : 'Settled'
              : 'Not settled'
          }
          className={
            settled
              ? 'col-span-2 bg-emerald-50 ring-emerald-100'
              : 'col-span-2 bg-rose-50 ring-rose-100'
          }
          valueClassName={
            settled ? 'font-semibold text-emerald-900' : 'font-semibold text-rose-900'
          }
        />
      </SummaryGrid>
      {row.returnNote ? <NoteBlock label="Return note" value={row.returnNote} /> : null}
    </>
  );
}

function BankDailyDetailContent({ row }) {
  const cashIn = Number(row.cashIn) || 0;
  const bankDeposit = Number(row.bankDeposit) || 0;
  const totalIncome = Number(row.totalIncome) || 0;
  const chequePortion = Math.max(0, totalIncome - cashIn);

  return (
    <>
      <SummaryGrid>
        <SummaryField label="Date" value={displayText(row.date)} className="col-span-2" />
        <SummaryField
          label="Cash in"
          value={formatMoney(cashIn)}
          valueClassName="tabular-nums text-emerald-800"
        />
        <SummaryField
          label="Bank deposit"
          value={formatMoney(bankDeposit)}
          valueClassName="tabular-nums text-sky-800"
        />
        <SummaryField
          label="Cheques"
          value={formatMoney(chequePortion)}
          valueClassName="tabular-nums text-violet-800"
        />
        <SummaryField
          label="Total income"
          value={formatMoney(totalIncome)}
          className="col-span-2 bg-indigo-50 ring-indigo-100"
          valueClassName="font-semibold tabular-nums"
        />
      </SummaryGrid>
      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Cash taken in is treated as deposited to the bank on the same day. Total income includes cash and cheques
        recorded on this date.
      </p>
    </>
  );
}

function PoChequeDetailContent({ row }) {
  const isTransfer = isPoBankTransferPayment(row);
  const chequeLabel = isTransfer
    ? row.accountLabel && row.chequeNumber
      ? `${row.accountLabel} · ${row.chequeNumber}`
      : row.chequeNumber
        ? row.chequeNumber
        : displayText(row.accountLabel)
    : row.accountLabel && row.chequeNumber
      ? `${row.accountLabel} · #${row.chequeNumber}`
      : row.chequeNumber
        ? `#${row.chequeNumber}`
        : displayText(row.accountLabel);
  return (
    <SummaryGrid>
      <SummaryField label={isTransfer ? 'Transfer date' : 'Converting date'} value={displayText(row.chequeDate)} />
      <SummaryField
        label={isTransfer ? 'Bank transfer' : 'Cheque'}
        value={chequeLabel}
        valueClassName="font-mono"
        className="col-span-2"
      />
      <SummaryField label="Bank account" value={displayText(row.accountLabel)} className="col-span-2" />
      <SummaryField label="Product" value={displayText(formatProductNameWithCode(row.product) || row.product)} />
      <SummaryField label="PO id" value={displayText(row.poId)} valueClassName="font-mono text-xs" />
      <SummaryField
        label="Amount"
        value={formatMoney(row.amount)}
        className="col-span-2 bg-rose-50 ring-rose-100"
        valueClassName="font-semibold tabular-nums text-rose-900"
      />
      {row.futureDated ? (
        <SummaryField
          label="Status"
          value={isTransfer ? 'Pending (future dated)' : 'Pending (future dated)'}
          className="col-span-2 bg-amber-50 ring-amber-100"
          valueClassName="font-semibold text-amber-900"
        />
      ) : (
        <SummaryField
          label="Status"
          value={isTransfer ? 'Deducted from bank account' : 'Cleared on converting date'}
          className="col-span-2 bg-slate-50 ring-slate-100"
          valueClassName="font-semibold text-slate-800"
        />
      )}
    </SummaryGrid>
  );
}

function BankChequeDetailContent({ row }) {
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Cheque date" value={displayText(row.chequeDate)} />
        <SummaryField label="Payment date" value={displayText(row.paymentDate)} />
        <SummaryField label="Customer" value={displayText(row.customerName)} className="col-span-2 sm:col-span-1" />
        <SummaryField label="Bill #" value={displayText(row.billNumber)} valueClassName="font-mono" />
        <SummaryField label="Cheque #" value={displayText(row.chequeNumber)} valueClassName="font-mono" />
        <SummaryField
          label="Cheque amount"
          value={formatMoney(row.amount)}
          className="col-span-2 bg-violet-50 ring-violet-100"
          valueClassName="font-semibold tabular-nums text-violet-900"
        />
        <SummaryField
          label="Bank deposit"
          value={row.chequeDeposited ? 'Marked as deposited' : 'Pending'}
          className={row.chequeDeposited ? 'bg-emerald-50 ring-emerald-100' : 'bg-amber-50 ring-amber-100'}
          valueClassName={row.chequeDeposited ? 'font-semibold text-emerald-900' : 'font-semibold text-amber-900'}
        />
        {row.chequeDeposited && row.chequeDepositedBy ? (
          <SummaryField label="Marked by" value={displayText(row.chequeDepositedBy)} />
        ) : null}
        {row.chequeDeposited && row.chequeDepositedAt ? (
          <SummaryField label="Marked at" value={displayText(row.chequeDepositedAt)} />
        ) : null}
        {row.chequeReturned ? (
          <SummaryField
            label="Return status"
            value="Marked as returned"
            className="col-span-2 bg-rose-50 ring-rose-100"
            valueClassName="font-semibold text-rose-900"
          />
        ) : null}
        {row.chequeReturned && row.chequeReturnedBy ? (
          <SummaryField label="Returned by" value={displayText(row.chequeReturnedBy)} />
        ) : null}
        {row.chequeReturned && row.chequeReturnedAt ? (
          <SummaryField label="Returned at" value={displayText(row.chequeReturnedAt)} />
        ) : null}
      </SummaryGrid>
    </>
  );
}

function CompanyChequeDetailContent({ row }) {
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Cheque date" value={displayText(row.chequeDate)} />
        <SummaryField label="Received date" value={displayText(row.receivedDate)} />
        <SummaryField label="Cheque #" value={displayText(row.chequeNumber)} valueClassName="font-mono" />
        <SummaryField label="Note" value={displayText(row.description)} className="col-span-2 sm:col-span-1" />
        <SummaryField
          label="Cheque amount"
          value={formatMoney(row.amount)}
          className="col-span-2 bg-violet-50 ring-violet-100"
          valueClassName="font-semibold tabular-nums text-violet-900"
        />
        <SummaryField
          label="Bank deposit"
          value={row.chequeDeposited ? 'Marked as deposited' : 'Pending'}
          className={row.chequeDeposited ? 'bg-emerald-50 ring-emerald-100' : 'bg-amber-50 ring-amber-100'}
          valueClassName={row.chequeDeposited ? 'font-semibold text-emerald-900' : 'font-semibold text-amber-900'}
        />
        {row.chequeDeposited && row.chequeDepositedBy ? (
          <SummaryField label="Marked by" value={displayText(row.chequeDepositedBy)} />
        ) : null}
        {row.chequeDeposited && row.chequeDepositedAt ? (
          <SummaryField label="Marked at" value={displayText(row.chequeDepositedAt)} />
        ) : null}
      </SummaryGrid>
    </>
  );
}

function OwnerChequeDetailContent({ row }) {
  return (
    <>
      <SummaryGrid>
        <SummaryField label="Cheque date" value={displayText(row.chequeDate)} />
        <SummaryField label="Received date" value={displayText(row.receivedDate)} />
        <SummaryField label="Cheque #" value={displayText(row.chequeNumber)} valueClassName="font-mono" />
        <SummaryField label="Note" value={displayText(row.description)} className="col-span-2 sm:col-span-1" />
        <SummaryField
          label="Cheque amount"
          value={formatMoney(row.amount)}
          className="col-span-2 bg-amber-50 ring-amber-100"
          valueClassName="font-semibold tabular-nums text-amber-900"
        />
        <SummaryField
          label="Bank deposit"
          value={row.chequeDeposited ? 'Marked as deposited' : 'Pending'}
          className={row.chequeDeposited ? 'bg-emerald-50 ring-emerald-100' : 'bg-amber-50 ring-amber-100'}
          valueClassName={row.chequeDeposited ? 'font-semibold text-emerald-900' : 'font-semibold text-amber-900'}
        />
        {row.chequeDeposited && row.chequeDepositedBy ? (
          <SummaryField label="Marked by" value={displayText(row.chequeDepositedBy)} />
        ) : null}
        {row.chequeDeposited && row.chequeDepositedAt ? (
          <SummaryField label="Marked at" value={displayText(row.chequeDepositedAt)} />
        ) : null}
      </SummaryGrid>
    </>
  );
}
