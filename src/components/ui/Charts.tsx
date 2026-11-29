import React from 'react';
import type { DailyBarPoint } from '@/lib/ledgerEngine';
import { formatINR } from '@/lib/money';

export function StackedAgingBar({
  bucket0to30Paise,
  bucket31to60Paise,
  bucket61PlusPaise,
  onClick,
}: {
  bucket0to30Paise: number;
  bucket31to60Paise: number;
  bucket61PlusPaise: number;
  onClick?: () => void;
}) {
  const total = bucket0to30Paise + bucket31to60Paise + bucket61PlusPaise;
  const p0 = total > 0 ? (bucket0to30Paise / total) * 100 : 100;
  const p31 = total > 0 ? (bucket31to60Paise / total) * 100 : 0;
  const p61 = total > 0 ? (bucket61PlusPaise / total) * 100 : 0;

  const content = (
    <div className="space-y-3">
      <div className="h-4 w-full rounded-full bg-paper-dark overflow-hidden flex">
        {total === 0 ? (
          <div className="h-full w-full bg-mist" />
        ) : (
          <>
            {p0 > 0 && (
              <div
                style={{ width: `${p0}%` }}
                className="h-full bg-green transition-all duration-300"
                title={`0-30 days: ${formatINR(bucket0to30Paise)}`}
              />
            )}
            {p31 > 0 && (
              <div
                style={{ width: `${p31}%` }}
                className="h-full bg-gold transition-all duration-300"
                title={`31-60 days: ${formatINR(bucket31to60Paise)}`}
              />
            )}
            {p61 > 0 && (
              <div
                style={{ width: `${p61}%` }}
                className="h-full bg-chili transition-all duration-300"
                title={`61+ days: ${formatINR(bucket61PlusPaise)}`}
              />
            )}
          </>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs sm:text-sm">
        <div className="flex flex-col">
          <span className="inline-flex items-center gap-1.5 text-text-muted">
            <span className="w-2.5 h-2.5 rounded-full bg-green shrink-0" />
            0–30d
          </span>
          <span className="font-bold font-money text-ink mt-0.5">
            {formatINR(bucket0to30Paise)}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="inline-flex items-center gap-1.5 text-text-muted">
            <span className="w-2.5 h-2.5 rounded-full bg-gold shrink-0" />
            31–60d
          </span>
          <span className="font-bold font-money text-ink mt-0.5">
            {formatINR(bucket31to60Paise)}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="inline-flex items-center gap-1.5 text-text-muted">
            <span className="w-2.5 h-2.5 rounded-full bg-chili shrink-0" />
            61+d
          </span>
          <span className="font-bold font-money text-chili mt-0.5">
            {formatINR(bucket61PlusPaise)}
          </span>
        </div>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left cursor-pointer"
      >
        {content}
      </button>
    );
  }
  return content;
}

export function DailySalesBarChart({
  points,
  salesLabel = 'Sales',
  collectionsLabel = 'Collections',
}: {
  points: DailyBarPoint[];
  salesLabel?: string;
  collectionsLabel?: string;
}) {
  const maxVal = Math.max(
    10000,
    ...points.flatMap((p) => [p.salesPaise, p.collectionsPaise]),
  );

  return (
    <div>
      <div className="flex items-center gap-4 text-xs text-text-muted mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-xs bg-ink inline-block" />
          {salesLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-xs bg-green/75 inline-block" />
          {collectionsLabel}
        </span>
      </div>

      <div className="flex items-end justify-between gap-1.5 h-36 pt-4 border-b border-mist pb-1 overflow-x-auto">
        {points.map((pt) => {
          const salesPct = Math.round((pt.salesPaise / maxVal) * 100);
          const collPct = Math.round((pt.collectionsPaise / maxVal) * 100);
          return (
            <div
              key={pt.dayStartTs}
              className="flex-1 min-w-[26px] flex flex-col items-center h-full justify-end group"
              title={`${pt.label} — ${salesLabel}: ${formatINR(pt.salesPaise)}, ${collectionsLabel}: ${formatINR(pt.collectionsPaise)}`}
            >
              <div className="flex items-end gap-1 w-full justify-center h-28">
                <div
                  style={{ height: `${Math.max(salesPct, pt.salesPaise > 0 ? 6 : 2)}%` }}
                  className={`w-2.5 sm:w-3 rounded-t-sm transition-all duration-300 ${
                    pt.salesPaise > 0 ? 'bg-ink' : 'bg-mist/60'
                  }`}
                />
                <div
                  style={{ height: `${Math.max(collPct, pt.collectionsPaise > 0 ? 6 : 2)}%` }}
                  className={`w-2.5 sm:w-3 rounded-t-sm transition-all duration-300 ${
                    pt.collectionsPaise > 0 ? 'bg-green/80' : 'bg-mist/40'
                  }`}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-1.5 mt-1.5">
        {points.map((pt, idx) => {
          const showLabel = points.length <= 10 || idx % 5 === 0 || idx === points.length - 1;
          return (
            <div
              key={pt.dayStartTs}
              className="flex-1 min-w-[26px] text-center text-[11px] text-text-muted truncate"
            >
              {showLabel ? pt.label : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}
