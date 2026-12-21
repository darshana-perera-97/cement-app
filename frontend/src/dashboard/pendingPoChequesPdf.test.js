import { downloadPendingPoChequesPdf, pendingPoChequeExportRows } from './pendingPoChequesPdf';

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

describe('pending purchase cheque PDF', () => {
  beforeEach(() => {
    mockAutoTableCalls.length = 0;
    mockSave.mockClear();
  });

  test('maps company, PO, cheque, and held converting date', () => {
    expect(
      pendingPoChequeExportRows([
        {
          product: 'TOKYO CEMENT BHC 50KG SLS 1247',
          distributorName: 'TOKYO EASTERN CEMENT COMPANY (PVT) LTD',
          poNumber: 'PO-0220',
          bankLabel: 'bank of Ceylon · #125506',
          chequeDate: '2026-12-22',
          amount: 1247400,
        },
        {
          product: 'SAMUDRA CEMENT OPC 50KG SLS 107',
          distributorName: 'TOKYO CEMENT COMPANY LANKA PLC',
          poNumber: 'PO-0221',
          bankLabel: 'HNB · #129758',
          chequeDate: '2026-12-27',
          chequeAction: 'hold',
          holdUntil: '2027-01-04',
          amount: 1227600,
        },
      ]),
    ).toEqual([
      [
        'TOKYO CEMENT BHC 50KG SLS 1247',
        'TOKYO EASTERN CEMENT COMPANY (PVT) LTD',
        'PO-0220',
        'bank of Ceylon · #125506',
        '22/12/2026',
        '1,247,400.00',
      ],
      [
        'SAMUDRA CEMENT OPC 50KG SLS 107',
        'TOKYO CEMENT COMPANY LANKA PLC',
        'PO-0221',
        'HNB · #129758',
        '27/12/2026 (held until 04/01/2027)',
        '1,227,600.00',
      ],
    ]);
  });

  test('downloads the filtered company report', () => {
    downloadPendingPoChequesPdf({
      rows: [
        {
          product: 'TOKYO CEMENT BHC 50KG SLS 1247',
          distributorName: 'TOKYO EASTERN CEMENT COMPANY (PVT) LTD',
          poNumber: 'PO-0210',
          bankLabel: 'bank of Ceylon · #125506',
          chequeDate: '2026-12-22',
          amount: 1247400,
        },
      ],
      filters: {
        company: 'TOKYO EASTERN CEMENT COMPANY (PVT) LTD',
        search: '125506',
      },
      shopName: 'Shakya Transport',
      generatedAt: new Date('2026-12-21T06:00:00'),
    });

    expect(mockAutoTableCalls[0].body).toEqual([
      ['Company', 'TOKYO EASTERN CEMENT COMPANY (PVT) LTD'],
      ['Search', '125506'],
    ]);
    expect(mockAutoTableCalls[1].body[0][1]).toBe('TOKYO EASTERN CEMENT COMPANY (PVT) LTD');
    expect(mockAutoTableCalls[1].foot[0][5]).toBe('1,247,400.00');
    expect(mockSave).toHaveBeenCalledWith('purchase-cheques-2026-12-21.pdf');
  });
});
