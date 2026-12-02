import {
  buildPurchaseOrderExportRows,
  downloadPurchaseOrdersListPdf,
  purchaseOrderExportTableBody,
} from './purchaseOrdersListPdf';

const mockAutoTableCalls = [];
const mockSave = jest.fn();

jest.mock('jspdf', () => {
  function jsPDF() {
    this.internal = {
      getNumberOfPages: () => 1,
      pageSize: {
        getHeight: () => 210,
        getWidth: () => 297,
      },
    };
    this.setFont = () => {};
    this.setFontSize = () => {};
    this.setTextColor = () => {};
    this.text = () => {};
    this.setPage = () => {};
    this.save = mockSave;
    this.lastAutoTable = null;
  }
  return { jsPDF };
});

jest.mock('jspdf-autotable', () => (doc, opts) => {
  mockAutoTableCalls.push(opts);
  const prev = doc.lastAutoTable?.finalY || 30;
  doc.lastAutoTable = { finalY: prev + 20 };
});

describe('purchase order list PDF rows', () => {
  beforeEach(() => {
    mockAutoTableCalls.length = 0;
    mockSave.mockClear();
  });

  test('maps one item and its cheque onto the download columns', () => {
    const rows = buildPurchaseOrderExportRows([
      {
        date: '2026-11-02',
        poNumber: 'PO-0012',
        vehicleNumber: 'WP-1234',
        distributionLocation: 'Colombo',
        product: 'OPC',
        quantity: 100,
        unitPrice: 1850,
        cheques: [
          {
            paymentType: 'cheque',
            chequeNumber: '445566',
            chequeDate: '2026-11-10',
            amount: 185000,
          },
        ],
      },
    ]);

    expect(rows).toEqual([
      {
        date: '2026-11-02',
        poNumber: 'PO-0012',
        lorryNumber: 'WP-1234',
        location: 'Colombo',
        itemName: 'OPC',
        amount: 100,
        unitPrice: 1850,
        chequeNumber: '445566',
        chequeAmount: 185000,
        chequeRealisingDate: '2026-11-10',
        cancelled: false,
      },
    ]);
    expect(purchaseOrderExportTableBody(rows)[0]).toEqual([
      '02/11/2026',
      'PO-0012',
      'WP-1234',
      'Colombo',
      'OPC',
      '100',
      '445566',
      '1,850.00',
      '185,000.00',
      '10/11/2026',
    ]);
  });

  test('keeps each shared item once and does not repeat the cheque amount', () => {
    const rows = buildPurchaseOrderExportRows([
      {
        date: '2026-11-03',
        poNumber: 'PO-0020',
        vehicleNumber: 'WP-99',
        distributionLocation: 'Kandy',
        chequeMode: 'shared',
        items: [
          { product: 'OPC', quantity: 40, unitPrice: 1800 },
          { product: 'PPC', quantity: 20, unitPrice: 1700 },
        ],
        cheques: [{ paymentType: 'cheque', chequeNumber: '100', chequeDate: '2026-11-12', amount: 106000 }],
      },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      itemName: 'OPC',
      amount: 40,
      unitPrice: 1800,
      chequeNumber: '100',
      chequeAmount: 106000,
    });
    expect(rows[1]).toMatchObject({
      itemName: 'PPC',
      amount: 20,
      unitPrice: 1700,
      chequeNumber: '',
      chequeAmount: '',
    });
  });

  test('lists each cheque once and uses the hold date as the realising date', () => {
    const rows = buildPurchaseOrderExportRows([
      {
        date: '2026-11-04',
        poNumber: 'PO-0030',
        vehicleNumber: 'WP-1',
        distributionLocation: 'Galle',
        product: 'OPC',
        quantity: 10,
        unitPrice: 2000,
        cheques: [
          {
            paymentType: 'cheque',
            chequeNumber: 'OLD',
            chequeDate: '2026-11-01',
            amount: 10000,
            chequeReturned: true,
          },
          {
            paymentType: 'cheque',
            chequeNumber: 'NEW',
            chequeDate: '2026-11-08',
            amount: 8000,
            chequeAction: 'hold',
            holdUntil: '2026-11-20',
          },
          { paymentType: 'cash', amount: 2000 },
          { paymentType: 'cheque', chequeNumber: 'GONE', chequeDate: '2026-11-09', amount: 500, cancelled: true },
        ],
      },
    ]);

    expect(rows.map((row) => row.chequeNumber)).toEqual(['NEW', 'Cash']);
    expect(rows[0]).toMatchObject({
      itemName: 'OPC',
      amount: 10,
      unitPrice: 2000,
      chequeAmount: 8000,
      chequeRealisingDate: '2026-11-20',
    });
    expect(rows[1]).toMatchObject({
      itemName: 'OPC',
      amount: '',
      unitPrice: '',
      chequeAmount: 2000,
      chequeRealisingDate: '',
    });
  });

  test('downloads a landscape table of the filtered columns', () => {
    downloadPurchaseOrdersListPdf({
      rows: [
        {
          date: '2026-11-02',
          poNumber: 'PO-0012',
          vehicleNumber: 'WP-1234',
          distributionLocation: 'Colombo',
          product: 'OPC',
          quantity: 100,
          unitPrice: 1850,
          cancelled: true,
          cheques: [{ paymentType: 'cheque', chequeNumber: '445566', chequeDate: '2026-11-10', amount: 185000 }],
        },
      ],
      filters: { search: 'OPC', dateFrom: '2026-11-01', dateTo: '', distributor: 'ABC Cement' },
      shopName: 'City Cement',
      generatedAt: new Date('2026-11-15T08:00:00'),
    });

    const table = mockAutoTableCalls.find((call) => (call.head?.[0] || []).includes('PO number'));
    expect(table.head[0]).toEqual([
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
    ]);
    expect(table.body[0][1]).toBe('PO-0012 (cancelled)');
    expect(mockSave).toHaveBeenCalledWith('purchase-orders-2026-11-15.pdf');
  });
});
