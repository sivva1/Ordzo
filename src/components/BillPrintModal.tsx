import React from 'react';
import { Download, Printer, X } from 'lucide-react';
import { Order, Restaurant, RestaurantSettings } from '../types';

interface BillPrintModalProps {
  order: Order;
  restaurant: Restaurant;
  settings: RestaurantSettings | null;
  onClose: () => void;
}

export const BillPrintModal: React.FC<BillPrintModalProps> = ({
  order,
  restaurant,
  settings,
  onClose,
}) => {
  const gstRate =
    order.subtotal > 0
      ? Number(((order.tax / order.subtotal) * 100).toFixed(1))
      : settings?.gstRate ?? 5;
  const halfRate = Number((gstRate / 2).toFixed(2));
  const cgst = Number((order.tax / 2).toFixed(2));
  const sgst = Number((order.tax - cgst).toFixed(2));

  const billDate = order.createdAtMs ? new Date(order.createdAtMs) : new Date();
  const formattedDate = billDate.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const formattedTime = billDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadText = () => {
    const lines = [
      restaurant.name.toUpperCase(),
      settings?.address || restaurant.city,
      settings?.phone ? `Ph: ${settings.phone}` : '',
      settings?.gstin ? `GSTIN: ${settings.gstin}` : '',
      '----------------------------------------',
      `TAX INVOICE: ${order.orderNumber}`,
      order.orderType === 'pickup'
        ? `Type: Pack & Pickup (${order.pickupSlotLabel || 'Scheduled'}) | Guest: ${order.customerName}`
        : `Table: ${order.tableNumber} | Guest: ${order.customerName}`,
      `Date: ${formattedDate} ${formattedTime}`,
      '----------------------------------------',
      ...order.items.map(
        (it) =>
          `${it.quantity}x ${it.name} (Rs.${it.unitPrice}) = Rs.${it.lineTotal}`
      ),
      '----------------------------------------',
      `Subtotal:        Rs.${order.subtotal.toFixed(2)}`,
      order.discountAmount && order.discountAmount > 0
        ? `Loyalty Disc:   -Rs.${order.discountAmount.toFixed(2)}`
        : '',
      `CGST (${halfRate}%):    Rs.${cgst.toFixed(2)}`,
      `SGST (${halfRate}%):    Rs.${sgst.toFixed(2)}`,
      `GRAND TOTAL:     Rs.${order.total.toFixed(2)}`,
      `Payment Status:  ${
        order.paymentStatus === 'paid_verified'
          ? order.paymentMethod === 'razorpay_online'
            ? 'PAID ONLINE (RAZORPAY)'
            : 'PAID (COUNTER VERIFIED)'
          : order.paymentStatus === 'counter_requested'
          ? 'COUNTER REQUESTED'
          : 'PAY AT COUNTER'
      }`,
      '----------------------------------------',
      settings?.upiId ? `UPI ID: ${settings.upiId}` : '',
      'Thank you for dining with us!',
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${order.orderNumber}-gst-bill.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-[#0F172A]">
              GST Tax Invoice Preview
            </h3>
            <p className="text-xs text-slate-500">Ready for 80mm thermal printer or A4 PDF</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bill preview"
            className="p-2 rounded-lg text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto bg-slate-50 flex-1">
          {/* Printable Bill Surface */}
          <div
            id="print-bill-receipt"
            className="bg-white border border-slate-200 rounded-xl p-5 font-mono text-xs text-[#0F172A] space-y-3 mx-auto max-w-[340px]"
          >
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <div className="font-display text-base font-bold uppercase tracking-tight">
                {restaurant.name}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {settings?.address || restaurant.city}
              </div>
              {settings?.phone && (
                <div className="text-[11px] text-slate-600">Tel: {settings.phone}</div>
              )}
              {settings?.gstin && (
                <div className="text-[11px] font-semibold text-[#0F172A] mt-1">
                  GSTIN: {settings.gstin}
                </div>
              )}
            </div>

            <div className="text-[11px] space-y-1 border-b border-dashed border-slate-300 pb-3">
              <div className="flex justify-between">
                <span className="text-slate-500">TAX INVOICE</span>
                <span className="font-bold">{order.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Order / Guest</span>
                <span>
                  {order.orderType === 'pickup' ? 'Pack & Pickup' : `Table ${order.tableNumber}`} ·{' '}
                  {order.customerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date & Time</span>
                <span>
                  {formattedDate}, {formattedTime}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Settlement</span>
                <span className="font-semibold">
                  {order.paymentStatus === 'paid_verified'
                    ? order.paymentMethod === 'razorpay_online'
                      ? 'PAID ONLINE (VERIFIED)'
                      : 'PAID (VERIFIED)'
                    : order.paymentStatus === 'counter_requested'
                    ? 'COUNTER PENDING'
                    : 'PAY AT COUNTER'}
                </span>
              </div>
            </div>

            <table className="w-full text-[11px] border-b border-dashed border-slate-300 pb-2">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="text-left py-1 font-medium">Item</th>
                  <th className="text-center py-1 font-medium">Qty</th>
                  <th className="text-right py-1 font-medium">Rate</th>
                  <th className="text-right py-1 font-medium">Amt</th>
                </tr>
              </thead>
              <tbody>
                {order.items.map((item, idx) => (
                  <tr key={`${item.menuItemId}-${idx}`} className="align-top">
                    <td className="py-1.5 pr-2 font-sans font-medium text-[#0F172A]">
                      {item.name}
                    </td>
                    <td className="py-1.5 text-center tabular-nums">{item.quantity}</td>
                    <td className="py-1.5 text-right tabular-nums">{item.unitPrice}</td>
                    <td className="py-1.5 text-right font-semibold tabular-nums">
                      {item.lineTotal.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-1 pt-1 text-[11px]">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="tabular-nums">₹{order.subtotal.toFixed(2)}</span>
              </div>
              {order.discountAmount && order.discountAmount > 0 ? (
                <div className="flex justify-between text-[#B45309] font-medium">
                  <span>Repeat Guest Loyalty</span>
                  <span className="tabular-nums">-₹{order.discountAmount.toFixed(2)}</span>
                </div>
              ) : null}
              <div className="flex justify-between text-slate-600">
                <span>CGST ({halfRate}%)</span>
                <span className="tabular-nums">₹{cgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST ({halfRate}%)</span>
                <span className="tabular-nums">₹{sgst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#0F172A] border-t border-dashed border-slate-300 pt-2 mt-2">
                <span>GRAND TOTAL</span>
                <span className="tabular-nums">₹{order.total.toFixed(2)}</span>
              </div>
            </div>

            {order.specialInstructions && (
              <div className="border-t border-dashed border-slate-300 pt-2 text-[10px] text-slate-600">
                Kitchen Note: {order.specialInstructions}
              </div>
            )}

            <div className="text-center border-t border-dashed border-slate-300 pt-3 text-[10px] text-slate-500 space-y-1">
              {settings?.upiId && (
                <div className="font-semibold text-[#0F172A]">
                  Pay via UPI: {settings.upiId}
                </div>
              )}
              <div>Thank you for dining with us!</div>
              <div>Powered by Ordzo</div>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleDownloadText}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download (.txt)
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print GST Bill
          </button>
        </div>
      </div>
    </div>
  );
};
