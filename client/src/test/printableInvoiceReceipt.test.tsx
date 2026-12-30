import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrintableInvoiceReceipt } from '../features/billing-history/components/PrintableInvoiceReceipt';
import type { BillingHistoryInvoice } from '../features/billing-history/types';
import type { AuthBusiness } from '../types/auth';

const baseBusiness: AuthBusiness = {
  id: 'b1',
  name: 'Sri Balaji Mart',
  legalName: 'Sri Balaji Retail Pvt Ltd',
  code: 'SBM01',
  status: 'ACTIVE',
  gstin: '29ABCDE1234F1Z5',
  address: '12 MG Road, Bengaluru',
  phone: '9876543210',
  printerPaperWidth: '80mm',
};

const makeInvoice = (overrides: Partial<BillingHistoryInvoice> = {}): BillingHistoryInvoice => ({
  id: 'inv-1',
  invoiceNumber: 'INV-2627-0042',
  customerId: 'cust-1',
  customerCode: 'CUST-1001',
  customerName: 'Ravi Stores',
  customerPhone: '9876500001',
  customerGstin: '29XYZAB5678C1Z2',
  customerType: 'Wholesale',
  invoiceDate: '2026-12-30T05:30:00.000Z',
  items: [
    {
      productId: 'p1',
      productName: 'Sunflower Oil 1L',
      sku: 'OIL-SF1L',
      unit: 'Bottle',
      quantity: 2,
      unitPricePaise: 15000,
      taxRatePercent: 5,
      lineSubtotalPaise: 30000,
      lineTaxPaise: 1500,
    },
  ],
  subtotalPaise: 30000,
  discountPaise: 0,
  taxPaise: 1500,
  grandTotalPaise: 31500,
  amountPaidPaise: 31500,
  balanceDuePaise: 0,
  paymentMethod: 'UPI',
  paymentStatus: 'Paid',
  invoiceStatus: 'Active',
  createdBy: 'Suresh',
  ...overrides,
});

describe('PrintableInvoiceReceipt', () => {
  it('renders fully paid receipt with company details, GSTIN, 4-column table, and receipt #', () => {
    render(
      <PrintableInvoiceReceipt
        invoice={makeInvoice()}
        business={baseBusiness}
        receiptReference="REC-2627-0042"
        receiptPaymentMethod="UPI"
      />,
    );

    const receipt = screen.getByTestId('printable-invoice-receipt');
    expect(within(receipt).getByText('Sri Balaji Retail Pvt Ltd')).toBeInTheDocument();
    expect(within(receipt).getByText('GSTIN: 29ABCDE1234F1Z5')).toBeInTheDocument();
    expect(within(receipt).getByText('12 MG Road, Bengaluru')).toBeInTheDocument();
    expect(within(receipt).getByText('Ph: 9876543210')).toBeInTheDocument();
    expect(within(receipt).getByText('INV-2627-0042')).toBeInTheDocument();
    expect(within(receipt).getByText('Ravi Stores')).toBeInTheDocument();
    expect(within(receipt).getByText('29XYZAB5678C1Z2')).toBeInTheDocument();

    const headers = within(receipt)
      .getAllByRole('columnheader')
      .map((th) => th.textContent?.trim());
    expect(headers).toEqual(['Product', 'Qty', 'Rate', 'Total']);

    expect(within(receipt).getByText('Sunflower Oil 1L')).toBeInTheDocument();
    expect(within(receipt).queryByText('OIL-SF1L')).not.toBeInTheDocument();
    expect(within(receipt).queryByText('Discount')).not.toBeInTheDocument();
    expect(within(receipt).getByText('GST (5%)')).toBeInTheDocument();
    expect(within(receipt).getByText('Grand Total')).toBeInTheDocument();
    expect(within(receipt).getByText('Paid')).toBeInTheDocument();
    expect(within(receipt).getByText('REC-2627-0042')).toBeInTheDocument();
    expect(within(receipt).getByText('₹0.00')).toBeInTheDocument();
  });

  it('renders partially paid and unpaid invoices with accurate payment status and balance due', () => {
    const { rerender } = render(
      <PrintableInvoiceReceipt
        invoice={makeInvoice({
          paymentStatus: 'Partial',
          amountPaidPaise: 10050,
          balanceDuePaise: 21450,
          paymentMethod: 'Cash',
        })}
        business={baseBusiness}
      />,
    );

    let receipt = screen.getByTestId('printable-invoice-receipt');
    expect(within(receipt).getByText('Partial')).toBeInTheDocument();
    expect(within(receipt).getByText('₹100.50')).toBeInTheDocument();
    expect(within(receipt).getByText('₹214.50')).toBeInTheDocument();
    expect(within(receipt).getByText('Cash')).toBeInTheDocument();

    rerender(
      <PrintableInvoiceReceipt
        invoice={makeInvoice({
          paymentStatus: 'Pending',
          amountPaidPaise: 0,
          balanceDuePaise: 31500,
          paymentMethod: 'Bank Transfer',
        })}
        business={baseBusiness}
      />,
    );

    receipt = screen.getByTestId('printable-invoice-receipt');
    expect(within(receipt).getByText('Unpaid')).toBeInTheDocument();
    expect(within(receipt).getByText('Bank Transfer')).toBeInTheDocument();
  });

  it('renders discount row and multi-rate GST breakdown for multiple products', () => {
    render(
      <PrintableInvoiceReceipt
        invoice={makeInvoice({
          items: [
            {
              productId: 'p1',
              productName: 'Sunflower Oil 1L',
              sku: 'OIL-1',
              unit: 'Bottle',
              quantity: 2,
              unitPricePaise: 10000,
              taxRatePercent: 5,
              lineSubtotalPaise: 20000,
              lineTaxPaise: 900,
            },
            {
              productId: 'p2',
              productName: 'Detergent Powder 1kg',
              sku: 'DET-1',
              unit: 'Pack',
              quantity: 1,
              unitPricePaise: 20000,
              taxRatePercent: 18,
              lineSubtotalPaise: 20000,
              lineTaxPaise: 3240,
            },
          ],
          subtotalPaise: 40000,
          discountPaise: 4000,
          taxPaise: 4140,
          grandTotalPaise: 40140,
          amountPaidPaise: 40140,
          balanceDuePaise: 0,
        })}
        business={baseBusiness}
      />,
    );

    const receipt = screen.getByTestId('printable-invoice-receipt');
    expect(within(receipt).getByText('Discount')).toBeInTheDocument();
    expect(within(receipt).getByText('-₹40.00')).toBeInTheDocument();
    expect(within(receipt).getByText('GST (5%)')).toBeInTheDocument();
    expect(within(receipt).getByText('GST (18%)')).toBeInTheDocument();
    expect(within(receipt).getByText('GST / Tax Total')).toBeInTheDocument();
    expect(within(receipt).getByText('Detergent Powder 1kg')).toBeInTheDocument();
  });

  it('omits GSTIN, address, and phone cleanly when not configured and adapts paper width', () => {
    const minimalBusiness: AuthBusiness = {
      id: 'b2',
      name: 'Corner Grocery',
      code: 'CG01',
      status: 'ACTIVE',
      printerPaperWidth: '58mm',
    };

    const { rerender } = render(
      <PrintableInvoiceReceipt
        invoice={makeInvoice({ customerGstin: undefined })}
        business={minimalBusiness}
      />,
    );

    const receipt = screen.getByTestId('printable-invoice-receipt');
    expect(within(receipt).getByText('Corner Grocery')).toBeInTheDocument();
    expect(within(receipt).queryByText(/GSTIN/i)).not.toBeInTheDocument();
    expect(within(receipt).queryByText(/Ph:/i)).not.toBeInTheDocument();
    expect(receipt.className).toContain('max-w-[54mm]');

    rerender(
      <PrintableInvoiceReceipt
        invoice={makeInvoice({ customerGstin: undefined })}
        business={{ ...minimalBusiness, printerPaperWidth: 'A4' }}
      />,
    );
    expect(screen.getByTestId('printable-invoice-receipt').className).toContain('max-w-[148mm]');
  });
});
