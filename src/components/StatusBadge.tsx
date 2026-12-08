import React from 'react';
import { Bell, CheckCircle2, ChefHat, Clock, UtensilsCrossed, XCircle } from 'lucide-react';
import { OrderStatus } from '../types';

const STATUS_META: Record<
  OrderStatus,
  { label: string; colorClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  new: {
    label: 'New Order',
    colorClass: 'text-amber-700 bg-amber-50 border-amber-200',
    Icon: Bell,
  },
  accepted: {
    label: 'Accepted',
    colorClass: 'text-sky-700 bg-sky-50 border-sky-200',
    Icon: CheckCircle2,
  },
  preparing: {
    label: 'Preparing',
    colorClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    Icon: ChefHat,
  },
  ready: {
    label: 'Ready to Serve',
    colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    Icon: UtensilsCrossed,
  },
  served: {
    label: 'Served',
    colorClass: 'text-zinc-700 bg-zinc-100 border-zinc-200',
    Icon: Clock,
  },
  rejected: {
    label: 'Declined',
    colorClass: 'text-red-700 bg-red-50 border-red-200',
    Icon: XCircle,
  },
};

export const StatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const meta = STATUS_META[status];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${meta.colorClass}`}
    >
      <Icon className="w-3.5 h-3.5" />
      {meta.label}
    </span>
  );
};
