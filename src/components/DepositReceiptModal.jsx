import React from 'react';
import { Printer, X, Wifi } from 'lucide-react';

export default function DepositReceiptModal({ record, settings = {}, onClose }) {
  if (!record) return null;

  const brand = settings.brand_name || 'CityFiber';
  const currency = settings.currency_symbol || '₹';
  const isRefund = record.type === 'refunded';
  const isForfeit = record.type === 'forfeited';
  const title = isRefund
    ? 'Security Deposit Refund Receipt'
    : isForfeit
      ? 'Security Deposit Forfeiture Receipt (No Refund)'
      : 'Refundable Security Deposit Receipt';
  const dateStr = (record.created_at || new Date().toISOString()).slice(0, 10);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto print:static print:block print:bg-white print:p-0 print:overflow-visible">
      <div className="animate-sheet-up bg-white rounded-t-3xl sm:rounded-xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto print:shadow-none print:rounded-none print:max-w-none print:overflow-visible">
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="text-sm font-semibold">
            {title} · <span className="font-mono-num text-amber-300">{record.receipt_no}</span>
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
              aria-label="Close receipt"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div id="printable-invoice" className="p-6 text-slate-900 text-xs leading-relaxed space-y-4 bg-white">
          <div className="flex items-start justify-between gap-4 border-b-2 border-slate-800 pb-3">
            <div className="flex items-start gap-3">
              <img
                src="/CityFiber.png"
                alt={brand}
                className="h-11 w-auto max-w-[115px] object-contain shrink-0"
              />
              <div>
                <div className="text-base font-bold text-slate-900">{brand} Broadband</div>
                <div className="text-[11px] text-slate-600">{settings.company_address || 'Local Fiber Operations'}</div>
                <div className="text-[11px] text-slate-600 font-mono-num">
                  Support: {settings.support_phone || '—'} · {settings.support_email || '—'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-bold uppercase tracking-wide text-slate-900">{title}</div>
              <div className="font-mono-num font-bold text-slate-800 mt-0.5">{record.receipt_no}</div>
              <div className="text-[11px] text-slate-500 font-mono-num">Date: {dateStr}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div>
              <div className="text-[10px] uppercase font-bold text-slate-500">Subscriber Details</div>
              <div className="font-bold text-slate-900 text-sm mt-0.5">{record.customer_name}</div>
              <div className="font-mono-num text-slate-600">
                ID: {record.customer_code} · Phone: {record.customer_phone}
              </div>
              {record.customer_address && (
                <div className="text-slate-600 mt-0.5">
                  {record.customer_address} {record.customer_area ? `(${record.customer_area})` : ''}
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase font-bold text-slate-500">
                {isRefund ? 'Net Refund Paid' : isForfeit ? 'Refund Paid to Customer' : 'Deposit Collected'}
              </div>
              <div className="text-xl font-extrabold font-mono-num text-slate-900 mt-0.5">
                {currency}{isForfeit ? '0' : Number(record.amount || 0).toLocaleString()}
              </div>
              {isForfeit && Number(record.deduction_amount || 0) > 0 && (
                <div className="text-[11px] font-semibold text-rose-700 font-mono-num">
                  Deposit Kept: {currency}{Number(record.deduction_amount).toLocaleString()}
                </div>
              )}
              <div className="text-[11px] text-slate-600">
                Mode: <strong>{record.method}</strong> {record.reference ? `· Ref: ${record.reference}` : ''}
              </div>
            </div>
          </div>

          {(Number(record.deduction_amount || 0) > 0 || Boolean(record.equipment_waived)) && (
            <div className="border border-amber-200 bg-amber-50/70 rounded-lg p-3 space-y-1 text-[11px]">
              {Number(record.deduction_amount || 0) > 0 && (
                <div>
                  <strong>Damage / Missing Equipment Deduction:</strong>{' '}
                  <span className="font-mono-num font-bold text-rose-700">
                    -{currency}{Number(record.deduction_amount).toLocaleString()}
                  </span>{' '}
                  {record.deduction_reason ? `(${record.deduction_reason})` : ''}
                </div>
              )}
              {Boolean(record.equipment_waived) && (
                <div>
                  <strong>Equipment Return Exception Approved:</strong> {record.waiver_reason || 'Approved by admin'}
                </div>
              )}
            </div>
          )}

          <div className="border border-slate-200 rounded-lg p-3.5 space-y-1.5">
            <div className="font-bold text-slate-800">Accounting &amp; Terms Note</div>
            <p className="text-[11px] text-slate-600">
              {isRefund
                ? 'This refundable security deposit has been settled and refunded to the subscriber upon return of the broadband router/ONT, cables, and accessories in working condition.'
                : isForfeit
                  ? 'Security deposit forfeited due to physical damage, tampering, or non-return of ISP-owned router/ONT equipment as per Terms & Conditions.'
                  : 'This amount is held strictly as a refundable security deposit for the broadband router/ONT and fiber equipment. It is NOT taxable broadband revenue and carries 0% GST. Refundable within ~30 days of cancellation upon returning all equipment undamaged with 1-month prior written notice.'}
            </p>
            {record.notes && (
              <div className="text-[11px] text-slate-700 pt-1">
                <strong>Remarks:</strong> {record.notes}
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
            <span>Non-GST Refundable Deposit Ledger · Excluded from Taxable Revenue &amp; P&amp;L</span>
            <span>Authorized Signatory ({brand})</span>
          </div>
        </div>
      </div>
    </div>
  );
}
