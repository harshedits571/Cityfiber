import React from 'react';
import { Printer, X, Wifi, Scissors } from 'lucide-react';
import { isGstEnabled } from '../utils/gst';

function numberToIndianWords(num) {
  const n = Math.round(Number(num) || 0);
  if (n === 0) return 'Zero';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (v) => {
    if (v < 20) return ones[v];
    return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
  };

  const threeDigits = (v) => {
    const h = Math.floor(v / 100);
    const r = v % 100;
    return (h ? ones[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? twoDigits(r) : '');
  };

  let res = '';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;

  if (crore) res += twoDigits(crore) + ' Crore ';
  if (lakh) res += twoDigits(lakh) + ' Lakh ';
  if (thousand) res += twoDigits(thousand) + ' Thousand ';
  if (rest) res += threeDigits(rest);

  return res.trim();
}

export default function PrepaidInvoiceModal({ payment, settings = {}, onClose }) {
  if (!payment) return null;

  const brand = settings.brand_name || 'CityFiber';
  const currency = settings.currency_symbol || '₹';
  const gstEnabled = isGstEnabled(settings);
  const totalAmount = Number(payment.amount || 0);
  const activationCharge = Number(payment.activation_charge || 0);
  const depositOnBill = Number(payment.deposit_collected || 0);
  const depositReceiptNo = payment.deposit_receipt_no || '';
  const depositOnFile = Number(payment.customer_security_deposit ?? 0);
  const depositStatus = payment.customer_deposit_status || (depositOnBill > 0 ? 'held' : 'not_collected');
  const grandTotalPaid = totalAmount + depositOnBill;
  const depositLabel =
    depositOnBill > 0
      ? 'Collected & Held'
      : depositStatus === 'held'
        ? 'Collected & Held'
        : depositStatus === 'refund_pending'
          ? 'Refund Pending'
          : depositStatus === 'refunded'
            ? 'Refunded'
            : depositStatus === 'forfeited'
              ? 'Forfeited'
              : 'Not collected';
  const taxableAmount = gstEnabled ? +(totalAmount / 1.18).toFixed(2) : +totalAmount.toFixed(2);
  const planTaxableAmount = Math.max(0, +(taxableAmount - activationCharge).toFixed(2));
  const cgst = gstEnabled ? +((totalAmount - taxableAmount) / 2).toFixed(2) : 0;
  const sgst = gstEnabled ? +(totalAmount - taxableAmount - cgst).toFixed(2) : 0;
  const invoiceNo = `INV-${String(payment.id).padStart(6, '0')}`;
  const invoiceDate = (payment.paid_at || new Date().toISOString()).slice(0, 10);
  const monthsMatch =
    String(payment.paid_for_month || '').match(/(\d+)\s*m\b/i) ||
    String(payment.notes || '').match(/(\d+)\s*month/i) ||
    String(payment.notes || '').match(/\((\d+)m\)/i);
  const billingMonths = monthsMatch ? Math.max(1, Number(monthsMatch[1])) : 1;
  const perMonthTaxable = +(planTaxableAmount / billingMonths).toFixed(2);
  const perMonthTotal = +(totalAmount / billingMonths).toFixed(2);
  const monthLabel = billingMonths === 1 ? '1 Month' : `${billingMonths} Months`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-start justify-center p-3 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-white rounded-xl max-w-4xl w-full shadow-2xl overflow-hidden my-auto print:shadow-none print:rounded-none print:max-w-none">
        {/* Screen-only Action Bar */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-sm font-semibold">
            Prepaid Tax Invoice · <span className="font-mono-num text-amber-300">{invoiceNo}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-[#E85D04] hover:bg-[#D95306] text-white text-xs font-semibold px-4 py-2 rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Close invoice"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable 1-Page A4 Invoice */}
        <div
          id="printable-invoice"
          className="p-5 sm:p-6 text-slate-900 text-[11px] leading-snug space-y-3 bg-white"
        >
          {/* Top Brand + Invoice Meta Header */}
          <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
            <div className="flex items-start gap-3">
              <img
                src="/CityFiber.png"
                alt={brand}
                className="h-12 w-auto max-w-[120px] object-contain shrink-0"
              />
              <div className="space-y-0.5">
                <div className="text-lg font-bold text-slate-900 leading-none">
                  {brand} Broadband
                </div>
                <div className="text-[10px] text-slate-600">
                  {settings.brand_tagline || 'Pure Optical Fiber Broadband'}
                </div>
                {settings.company_address && (
                  <div className="text-[10px] text-slate-600">{settings.company_address}</div>
                )}
                <div className="text-[10px] text-slate-700 font-mono-num">
                  Support: {settings.support_phone || '—'} · {settings.support_email || '—'}
                </div>
                {settings.company_gstin && (
                  <div className="text-[10px] font-mono-num font-bold text-slate-800">
                    GSTIN: {settings.company_gstin} · HSN/SAC: 998412
                  </div>
                )}
              </div>
            </div>

            <div className="text-right space-y-0.5 shrink-0">
              <div className="text-sm font-bold uppercase tracking-wide text-slate-900">
                Tax Invoice (Prepaid)
              </div>
              <div className="text-[11px]">
                Account No:{' '}
                <span className="font-mono-num font-bold">{payment.customer_code || '—'}</span>
                <span className="mx-1.5 text-slate-300">|</span>
                Invoice No: <span className="font-mono-num font-bold">{invoiceNo}</span>
              </div>
              <div className="text-[11px]">
                Invoice Date: <span className="font-mono-num font-semibold">{invoiceDate}</span>
              </div>
              <div className="text-[11px]">
                Prepaid Validity:{' '}
                <span className="font-mono-num font-semibold">
                  {invoiceDate} to {payment.next_due_date || '—'}
                </span>
              </div>
            </div>
          </div>

          {/* 4-Column Subscriber & Payment Box (BSNL Top Grid Style) */}
          <div className="grid grid-cols-12 border border-slate-400">
            <div className="col-span-5 p-2.5 border-r border-slate-400 space-y-0.5">
              <div className="text-[10px] font-bold uppercase text-slate-500">
                Subscriber &amp; Installation Address
              </div>
              <div className="font-bold text-xs text-slate-900">{payment.customer_name}</div>
              <div className="text-[11px] text-slate-700">
                {payment.customer_address || '—'}
                {payment.customer_area ? `, ${payment.customer_area}` : ''}
              </div>
              {payment.customer_email && (
                <div className="text-[10px] text-slate-600">Email: {payment.customer_email}</div>
              )}
            </div>

            <div className="col-span-3 p-2.5 border-r border-slate-400 flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">
                  Registered Phone / ID
                </div>
                <div className="font-mono-num font-bold text-xs text-slate-900 mt-0.5">
                  {payment.customer_phone || '—'}
                </div>
                <div className="font-mono-num text-[10px] text-slate-600">
                  ID: {payment.customer_code || '—'}
                </div>
              </div>
              <div className="pt-1 border-t border-slate-200 text-[10px]">
                <span className="text-slate-500">Plan:</span>{' '}
                <span className="font-semibold text-slate-900">
                  {payment.plan_name || 'Fiber'} ({payment.speed_mbps || 0} Mbps) · {monthLabel}
                </span>
              </div>
            </div>

            <div className="col-span-2 p-2.5 border-r border-slate-400 text-center flex flex-col justify-center">
              <div className="text-[10px] font-bold uppercase text-slate-500">Total Paid</div>
              <div className="font-mono-num font-bold text-sm text-emerald-700 mt-0.5">
                {currency}
                {grandTotalPaid.toFixed(2)}
              </div>
              <div className="mt-1 inline-block mx-auto px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold uppercase">
                PAID
              </div>
            </div>

            <div className="col-span-2 p-2.5 text-center flex flex-col justify-center space-y-1">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Next Renewal</div>
                <div className="font-mono-num font-bold text-xs text-slate-900">
                  {payment.next_due_date || '—'}
                </div>
              </div>
              <div className="pt-1 border-t border-slate-200 text-[9px] text-slate-600 leading-tight">
                Deposit:{' '}
                <strong className="font-mono-num text-slate-900">
                  {currency}
                  {(depositOnBill > 0 ? depositOnBill : depositOnFile).toLocaleString()}
                </strong>{' '}
                <span>({depositLabel})</span>
              </div>
            </div>
          </div>

          {/* Account Summary Strip (BSNL Math Bar) */}
          <div>
            <div className="text-xs font-bold text-slate-800 mb-1">Prepaid Account Summary</div>
            <div className="grid grid-cols-5 border border-slate-400 text-center">
              <div className="p-2 border-r border-slate-400">
                <div className="text-[9px] font-bold uppercase text-slate-500">
                  Taxable Plan Value
                </div>
                <div className="font-mono-num font-semibold text-xs mt-0.5">
                  {currency} {taxableAmount.toFixed(2)}
                </div>
              </div>
              <div className="p-2 border-r border-slate-400">
                <div className="text-[9px] font-bold uppercase text-slate-500">CGST (9%)</div>
                <div className="font-mono-num font-semibold text-xs mt-0.5">
                  {currency} {cgst.toFixed(2)}
                </div>
              </div>
              <div className="p-2 border-r border-slate-400">
                <div className="text-[9px] font-bold uppercase text-slate-500">SGST (9%)</div>
                <div className="font-mono-num font-semibold text-xs mt-0.5">
                  {currency} {sgst.toFixed(2)}
                </div>
              </div>
              <div className="p-2 border-r border-slate-400 bg-slate-50">
                <div className="text-[9px] font-bold uppercase text-slate-500">Total Paid</div>
                <div className="font-mono-num font-bold text-xs text-emerald-700 mt-0.5">
                  {currency} {grandTotalPaid.toFixed(2)}
                </div>
              </div>
              <div className="p-2">
                <div className="text-[9px] font-bold uppercase text-slate-500">Balance Due</div>
                <div className="font-mono-num font-bold text-xs mt-0.5">{currency} 0.00</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] mt-1">
              <span>
                Security Deposit on File (Non-GST, Refundable):{' '}
                <strong className="font-mono-num">
                  {currency} {(depositOnBill > 0 ? depositOnBill : depositOnFile).toLocaleString()} ({depositLabel})
                </strong>
              </span>
              <span>
                Amount in Words:{' '}
                <strong>Rupees {numberToIndianWords(grandTotalPaid)} Only</strong>
              </span>
            </div>
          </div>

          {/* 2-Column Charges Breakdown & Payment/Service Details */}
          <div className="grid grid-cols-12 border border-slate-400">
            {/* Left: Summary of Prepaid Charges */}
            <div className="col-span-7 border-r border-slate-400 p-2.5 space-y-1.5">
              <div className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                Summary of Prepaid Charges
              </div>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="text-left py-1 font-semibold">Description</th>
                    <th className="text-right py-1 font-semibold">Amount ({currency})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="py-1">
                      <div className="font-medium text-slate-900">
                        Prepaid Plan Charges — {payment.plan_name || 'Fiber'} ({payment.speed_mbps || 0} Mbps)
                      </div>
                      <div className="text-[10px] text-slate-500 font-mono-num">
                        {monthLabel} × {currency}
                        {perMonthTaxable.toFixed(2)}/mo {gstEnabled ? '(excl. GST)' : ''}
                      </div>
                    </td>
                    <td className="py-1 text-right font-mono-num align-top">{planTaxableAmount.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Installation / Activation Charges</td>
                    <td className="py-1 text-right font-mono-num">{activationCharge.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="py-1">Data Usage Policy</td>
                    <td className="py-1 text-right font-medium">Unlimited (No FUP)</td>
                  </tr>
                  <tr className="font-semibold bg-slate-50">
                    <td className="py-1">Total Taxable Value (HSN/SAC: 998412)</td>
                    <td className="py-1 text-right font-mono-num">{taxableAmount.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="py-1">CGST @ 9.00%</td>
                    <td className="py-1 text-right font-mono-num">{cgst.toFixed(2)}</td>
                  </tr>
                  <tr>
                    <td className="py-1">SGST / UTGST @ 9.00%</td>
                    <td className="py-1 text-right font-mono-num">{sgst.toFixed(2)}</td>
                  </tr>
                  <tr className="font-bold text-slate-900 bg-slate-100">
                    <td className="py-1.5 px-1">
                      <div>Plan Charges Total {gstEnabled ? '(incl. 18% GST)' : '(No GST)'}</div>
                      <div className="text-[10px] font-normal text-slate-600 font-mono-num">
                        {currency}
                        {perMonthTotal.toFixed(2)}/mo {gstEnabled ? 'incl. GST' : ''} × {monthLabel}
                      </div>
                    </td>
                    <td className="py-1.5 px-1 text-right font-mono-num align-top">
                      {currency} {totalAmount.toFixed(2)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1 text-indigo-900">
                      <div>
                        Refundable Security Deposit (0% GST{' '}
                        {depositOnBill > 0
                          ? `· ${depositReceiptNo || 'Collected from customer'}`
                          : `· ${depositLabel}: ${currency}${depositOnFile.toLocaleString()}`}
                        )
                      </div>
                      {depositOnBill > 0 && (
                        <div className="text-[10px] text-indigo-700">
                          Separated from Plan &amp; GST charges (100% refundable on equipment return)
                        </div>
                      )}
                    </td>
                    <td className="py-1 text-right font-mono-num text-indigo-900 align-top">
                      {depositOnBill > 0 ? depositOnBill.toFixed(2) : '0.00'}
                    </td>
                  </tr>
                  <tr className="font-extrabold text-slate-900 bg-emerald-50">
                    <td className="py-1.5 px-1">
                      {depositOnBill > 0
                        ? 'Grand Total Collected (Plan + GST + Deposit)'
                        : 'Grand Total Paid (Plan + GST Only)'}
                    </td>
                    <td className="py-1.5 px-1 text-right font-mono-num text-emerald-800">
                      {currency} {grandTotalPaid.toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Right: Payment & Service Information */}
            <div className="col-span-5 p-2.5 space-y-2 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  Transaction &amp; Service Details
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-[10px]">
                  <span className="text-slate-500">Payment Mode:</span>
                  <span className="font-semibold text-right">{payment.method}</span>

                  <span className="text-slate-500">Transaction Ref:</span>
                  <span className="font-mono-num font-semibold text-right break-all">
                    {payment.reference || invoiceNo}
                  </span>

                  <span className="text-slate-500">Payment Date:</span>
                  <span className="font-mono-num font-semibold text-right">{invoiceDate}</span>

                  <span className="text-slate-500">Billing Cycle:</span>
                  <span className="font-mono-num font-semibold text-right">
                    {payment.paid_for_month || invoiceDate.slice(0, 7)}
                  </span>

                  <span className="text-slate-500">Service Type:</span>
                  <span className="font-semibold text-right">Prepaid FTTH</span>

                  <span className="text-slate-500">Reverse Charge:</span>
                  <span className="font-semibold text-right">Not Applicable</span>
                </div>
              </div>

              <div className="p-2 rounded bg-slate-50 border border-slate-200 text-[10px] space-y-0.5">
                <div className="font-bold text-slate-800">Authorized Billing Desk</div>
                <div>{brand} Operations &amp; Support</div>
                <div className="font-mono-num">
                  Helpline: {settings.support_phone || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Important Customer Information & Prepaid Terms (BSNL Page 2 Condensed) */}
          <div className="border border-slate-400">
            <div className="bg-slate-100 border-b border-slate-400 px-3 py-1 font-bold text-[11px] text-slate-800">
              Important Customer Information &amp; Prepaid Terms
            </div>
            <div className="grid grid-cols-2 divide-x divide-slate-400 text-[10px] text-slate-700">
              <div className="p-2.5 space-y-1">
                <div className="font-bold text-slate-900">Ways to Renew &amp; Support</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Check your active plan, validity &amp; invoices in the Quick Pay Portal.</li>
                  <li>Pay renewals via direct UPI, Bank Transfer, or Cash before expiry to avoid disconnection.</li>
                  <li>For line faults or plan changes, call {settings.support_phone || 'our support desk'}.</li>
                </ul>
              </div>
              <div className="p-2.5 space-y-1">
                <div className="font-bold text-slate-900">Equipment, Cancellation &amp; Refund Rules</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Router/ONT &amp; fiber equipment remain {brand} property against the ₹1,500 refundable deposit.</li>
                  <li>Cancellation requires a written letter to our office 1 month prior &amp; return of all equipment.</li>
                  <li>Deposit refund (~30 days) applies only if equipment has no physical damage or tampering.</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Perforated Bottom Payment Receipt Slip */}
          <div className="pt-1">
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
              <Scissors className="w-3 h-3" />
              <span className="flex-1 border-t border-dashed border-slate-400" />
            </div>
            <div className="grid grid-cols-12 border border-slate-400">
              <div className="col-span-7 p-2.5 border-r border-slate-400 space-y-1.5">
                <div className="flex items-center justify-between font-bold text-[11px]">
                  <span>{brand.toUpperCase()} BROADBAND</span>
                  <span>PREPAID PAYMENT RECEIPT SLIP</span>
                </div>
                <div className="text-[10px] text-slate-700">
                  Received with thanks from <strong>{payment.customer_name}</strong> ({payment.customer_code || '—'}) a sum of{' '}
                  <strong className="font-mono-num">
                    {currency}
                    {totalAmount.toFixed(2)}
                  </strong>{' '}
                  via <strong>{payment.method}</strong> (Ref:{' '}
                  <span className="font-mono-num">{payment.reference || invoiceNo}</span>).
                </div>
                <div className="text-[10px] text-slate-500">
                  Coverage: {settings.service_areas || 'Local Fiber Network'}
                </div>
              </div>
              <div className="col-span-5 text-[10px]">
                <div className="grid grid-cols-2 border-b border-slate-300 px-2 py-0.5">
                  <span className="text-slate-500">Invoice No</span>
                  <span className="font-mono-num font-bold text-right">{invoiceNo}</span>
                </div>
                <div className="grid grid-cols-2 border-b border-slate-300 px-2 py-0.5">
                  <span className="text-slate-500">Invoice Date</span>
                  <span className="font-mono-num font-semibold text-right">{invoiceDate}</span>
                </div>
                <div className="grid grid-cols-2 border-b border-slate-300 px-2 py-0.5">
                  <span className="text-slate-500">Account / Phone</span>
                  <span className="font-mono-num font-semibold text-right">
                    {payment.customer_code} / {payment.customer_phone}
                  </span>
                </div>
                <div className="grid grid-cols-2 border-b border-slate-300 px-2 py-0.5">
                  <span className="text-slate-500">Next Due Date</span>
                  <span className="font-mono-num font-semibold text-right">
                    {payment.next_due_date || '—'}
                  </span>
                </div>
                <div className="grid grid-cols-2 px-2 py-0.5 bg-slate-100 font-bold">
                  <span>Amount Paid</span>
                  <span className="font-mono-num text-right">
                    {currency} {totalAmount.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Legal Line */}
          <div className="flex items-center justify-between text-[9px] text-slate-500 pt-1">
            <span>This is a Computer generated Prepaid Tax Invoice and does not require any Signature.</span>
            <span>Page 1 of 1</span>
          </div>
        </div>
      </div>
    </div>
  );
}
