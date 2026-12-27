import type { WorkshopInfo } from '../types';

export function formatUsd(amount: number, decimals = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return safe < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatSyp(usdAmount: number, rate: number): string {
  const safe = Number.isFinite(usdAmount) ? usdAmount : 0;
  const syp = Math.round(safe * (rate || 0));
  return `${syp.toLocaleString('en-US')} ل.س`;
}

export function formatCurrencyDual(
  usdAmount: number,
  workshop: WorkshopInfo,
  decimals = 2
): { usd: string; syp: string | null } {
  return {
    usd: formatUsd(usdAmount, decimals),
    syp: workshop.showSyp ? formatSyp(usdAmount, workshop.sypExchangeRate) : null,
  };
}

export function formatNum(val: number, decimals = 2): string {
  const safe = Number.isFinite(val) ? val : 0;
  return Number(safe.toFixed(decimals)).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
