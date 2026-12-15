import React, { useMemo, useState } from 'react';
import { CheckCircle2, CreditCard, Plus, Trash2, Users, X } from 'lucide-react';
import { Order } from '../types';

interface SplitBillModalProps {
  order: Order;
  upiId?: string;
  onClose: () => void;
  onRequestCounterPay?: (method: 'pay_at_counter' | 'upi_counter') => Promise<void>;
  dark?: boolean;
}

type SplitMode = 'equal' | 'items' | 'custom';

export const SplitBillModal: React.FC<SplitBillModalProps> = ({
  order,
  upiId,
  onClose,
  onRequestCounterPay,
  dark = false,
}) => {
  const initialDiners = useMemo(() => {
    const names = Array.from(
      new Set(order.items.map((it) => it.addedBy?.trim()).filter(Boolean))
    );
    if (names.length >= 2) return names;
    return [names[0] || order.customerName || 'Diner 1', 'Diner 2'];
  }, [order]);

  const [mode, setMode] = useState<SplitMode>('equal');
  const [equalCount, setEqualCount] = useState<number>(Math.max(2, initialDiners.length));

  // Individual item split: map line index -> diner name
  const [itemOwners, setItemOwners] = useState<Record<number, string>>(() => {
    const map: Record<number, string> = {};
    order.items.forEach((it, idx) => {
      map[idx] = it.addedBy?.trim() || initialDiners[0];
    });
    return map;
  });

  // Custom split rows
  const [customRows, setCustomRows] = useState<Array<{ name: string; amount: string }>>(() => {
    const n = initialDiners.length;
    const base = Math.floor(order.total / n);
    const rem = order.total - base * n;
    return initialDiners.map((name, i) => ({
      name,
      amount: String(base + (i === 0 ? rem : 0)),
    }));
  });

  const [paymentMethod, setPaymentMethod] = useState<'pay_at_counter' | 'upi_counter'>(
    order.paymentMethod === 'upi_counter' ? 'upi_counter' : 'pay_at_counter'
  );
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payNotice, setPayNotice] = useState<string | null>(null);

  // Equal shares summing accurately to order.total
  const equalShares = useMemo(() => {
    const count = Math.max(1, Math.min(12, equalCount));
    const totalPaise = Math.round(order.total * 100);
    const basePaise = Math.floor(totalPaise / count);
    const remainderPaise = totalPaise - basePaise * count;
    return Array.from({ length: count }, (_, idx) => ({
      name: initialDiners[idx] || `Diner ${idx + 1}`,
      amount: (basePaise + (idx < remainderPaise ? 1 : 0)) / 100,
    }));
  }, [equalCount, order.total, initialDiners]);

  // Itemized shares with proportional GST & discount so total matches exactly
  const itemShares = useMemo(() => {
    const diners = Array.from(new Set([...initialDiners, ...Object.values(itemOwners)]));
    const rawByDiner = new Map<string, number>();
    diners.forEach((d) => rawByDiner.set(d, 0));

    let itemsSum = 0;
    order.items.forEach((it, idx) => {
      const owner = itemOwners[idx] || diners[0];
      rawByDiner.set(owner, (rawByDiner.get(owner) || 0) + it.lineTotal);
      itemsSum += it.lineTotal;
    });

    const totalPaise = Math.round(order.total * 100);
    let allocatedPaise = 0;
    const result = diners.map((name, idx) => {
      const raw = rawByDiner.get(name) || 0;
      if (idx === diners.length - 1) {
        return {
          name,
          subtotal: raw,
          amount: Math.max(0, (totalPaise - allocatedPaise) / 100),
        };
      }
      const sharePaise = itemsSum > 0 ? Math.round((raw / itemsSum) * totalPaise) : 0;
      allocatedPaise += sharePaise;
      return {
        name,
        subtotal: raw,
        amount: sharePaise / 100,
      };
    });
    return result;
  }, [order, itemOwners, initialDiners]);

  const customSum = useMemo(
    () =>
      Number(
        customRows.reduce((s, r) => s + (Number(r.amount) > 0 ? Number(r.amount) : 0), 0).toFixed(2)
      ),
    [customRows]
  );
  const customDiff = Number((order.total - customSum).toFixed(2));

  const handleConfirmCounterRequest = async () => {
    if (!onRequestCounterPay || submittingPay) return;
    if (mode === 'custom' && Math.abs(customDiff) > 0.01) return;
    setSubmittingPay(true);
    try {
      await onRequestCounterPay(paymentMethod);
      setPayNotice(
        paymentMethod === 'upi_counter'
          ? 'Counter alerted! Please show your UPI confirmation at the billing desk.'
          : 'Pay-at-Counter request sent! Your bill will be verified by staff at the desk.'
      );
    } finally {
      setSubmittingPay(false);
    }
  };

  const surface = dark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-[#0F172A]';
  const mutedText = dark ? 'text-slate-400' : 'text-slate-500';
  const subBox = dark ? 'bg-slate-800/80 border-slate-700' : 'bg-slate-50 border-slate-200';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4">
      <div className={`border rounded-t-3xl sm:rounded-2xl max-w-lg w-full max-h-[92vh] flex flex-col overflow-hidden ${surface}`}>
        <div className={`px-5 py-4 border-b flex items-center justify-between ${dark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div>
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <Users className={`w-4 h-4 ${dark ? 'text-amber-400' : 'text-[#B45309]'}`} />
              Split Bill · {order.orderNumber}
            </h3>
            <p className={`text-xs ${mutedText}`}>
              Total ₹{order.total.toFixed(2)} (incl. GST ₹{order.tax.toFixed(2)}
              {order.discountAmount ? ` · Loyalty -₹${order.discountAmount}` : ''})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close split bill"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Mode Tabs */}
          <div className={`grid grid-cols-3 gap-1.5 p-1 rounded-xl border ${subBox}`}>
            {(
              [
                { id: 'equal', label: 'Equal Split' },
                { id: 'items', label: 'By Item' },
                { id: 'custom', label: 'Custom ₹' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === t.id
                    ? 'bg-[#FACC15] text-[#18181B]'
                    : `${mutedText} hover:opacity-80`
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {mode === 'equal' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Number of diners</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEqualCount((c) => Math.max(2, c - 1))}
                    className={`w-8 h-8 rounded-lg border font-bold cursor-pointer ${subBox}`}
                  >
                    -
                  </button>
                  <span className="font-mono text-base font-bold w-8 text-center tabular-nums">
                    {equalCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEqualCount((c) => Math.min(12, c + 1))}
                    className={`w-8 h-8 rounded-lg border font-bold cursor-pointer ${subBox}`}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className={`rounded-xl border divide-y ${dark ? 'border-slate-700 divide-slate-800' : 'border-slate-200 divide-slate-100'}`}>
                {equalShares.map((s, idx) => (
                  <div key={idx} className="px-4 py-3 flex items-center justify-between text-sm">
                    <span className="font-medium">{s.name}</span>
                    <span className={`font-mono font-bold tabular-nums ${dark ? 'text-amber-400' : 'text-[#B45309]'}`}>
                      ₹{s.amount.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'items' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className={`text-xs font-semibold ${mutedText}`}>
                  Assign each dish to a diner (GST &amp; discounts split proportionally):
                </div>
                {order.items.map((it, idx) => (
                  <div
                    key={`${it.menuItemId}-${idx}`}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${subBox}`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">
                        {it.quantity}× {it.name}
                      </div>
                      <div className={`text-xs font-mono ${mutedText}`}>₹{it.lineTotal}</div>
                    </div>
                    <select
                      value={itemOwners[idx] || initialDiners[0]}
                      onChange={(e) =>
                        setItemOwners((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold shrink-0 ${
                        dark ? 'bg-slate-900 border-slate-600 text-white' : 'bg-white border-slate-300 text-[#0F172A]'
                      }`}
                    >
                      {initialDiners.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className={`rounded-xl border divide-y ${dark ? 'border-slate-700 divide-slate-800' : 'border-slate-200 divide-slate-100'}`}>
                {itemShares.map((s) => (
                  <div key={s.name} className="px-4 py-3 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-medium">{s.name}</span>
                      <span className={`text-xs ml-2 ${mutedText}`}>
                        (items ₹{s.subtotal.toFixed(0)})
                      </span>
                    </div>
                    <span className={`font-mono font-bold tabular-nums ${dark ? 'text-amber-400' : 'text-[#B45309]'}`}>
                      ₹{s.amount.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'custom' && (
            <div className="space-y-3">
              {customRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={row.name}
                    maxLength={30}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                      )
                    }
                    className={`flex-1 px-3 py-2 rounded-lg border text-sm ${
                      dark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-200'
                    }`}
                  />
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={row.amount}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                      )
                    }
                    className={`w-28 px-3 py-2 rounded-lg border text-sm font-mono text-right ${
                      dark ? 'bg-slate-800 border-slate-700 text-white' : 'bg-white border-slate-200'
                    }`}
                  />
                  {customRows.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomRows((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setCustomRows((prev) => [
                      ...prev,
                      { name: `Diner ${prev.length + 1}`, amount: '0' },
                    ])
                  }
                  className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${dark ? 'text-amber-400' : 'text-[#B45309]'}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Diner
                </button>
                <div
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    Math.abs(customDiff) <= 0.01 ? (dark ? 'text-amber-400' : 'text-[#B45309]') : 'text-red-600'
                  }`}
                >
                  {Math.abs(customDiff) <= 0.01
                    ? 'Exact total matched'
                    : `Remaining: ₹${customDiff.toFixed(2)}`}
                </div>
              </div>
            </div>
          )}

          {/* Pay-at-Counter / Settlement Status */}
          <div className={`rounded-xl border p-4 space-y-3 ${subBox}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <CreditCard className={`w-3.5 h-3.5 ${dark ? 'text-amber-400' : 'text-[#B45309]'}`} />
                Settlement Mode
              </span>
              <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                {order.paymentStatus === 'paid_verified'
                  ? order.paymentMethod === 'razorpay_online'
                    ? 'Paid Online · Razorpay'
                    : 'Paid · Counter Verified'
                  : order.paymentStatus === 'counter_requested'
                  ? 'Counter Requested'
                  : 'Pay at Counter'}
              </span>
            </div>

            {upiId && (
              <div className="text-xs">
                Restaurant UPI ID: <span className="font-mono font-semibold">{upiId}</span>
              </div>
            )}

            {onRequestCounterPay && order.paymentStatus !== 'paid_verified' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('pay_at_counter')}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    paymentMethod === 'pay_at_counter'
                      ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                      : dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  Cash / Card at Counter
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('upi_counter')}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                    paymentMethod === 'upi_counter'
                      ? 'border-amber-500 bg-amber-50 text-[#B45309]'
                      : dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  UPI + Show Counter
                </button>
              </div>
            )}

            {payNotice && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[#B45309]" />
                <span>{payNotice}</span>
              </div>
            )}
          </div>
        </div>

        <div className={`px-5 py-4 border-t flex items-center justify-end gap-2.5 ${dark ? 'border-slate-800' : 'border-slate-200'}`}>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
              dark ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'
            }`}
          >
            Close
          </button>
          {onRequestCounterPay && order.paymentStatus !== 'paid_verified' && (
            <button
              type="button"
              disabled={submittingPay || (mode === 'custom' && Math.abs(customDiff) > 0.01)}
              onClick={handleConfirmCounterRequest}
              className="px-4 py-2 rounded-lg bg-[#FACC15] text-[#18181B] text-xs font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
            >
              {submittingPay ? 'Sending...' : 'Request Counter Settlement'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
