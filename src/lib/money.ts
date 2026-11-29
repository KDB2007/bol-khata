const inrIntegerFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

export function formatIndianNumber(rupees: number): string {
  const abs = Math.abs(rupees);
  if (Number.isInteger(abs)) {
    return inrIntegerFormatter.format(abs);
  }
  return inrDecimalFormatter.format(abs);
}

export function formatINR(paise: number, options?: { showPlus?: boolean }): string {
  const rupees = paise / 100;
  const absFormatted = formatIndianNumber(Math.abs(rupees));
  if (paise < 0) {
    return `-₹${absFormatted}`;
  }
  if (paise > 0 && options?.showPlus) {
    return `+₹${absFormatted}`;
  }
  return `₹${absFormatted}`;
}

export function formatBalanceDisplay(
  balancePaise: number,
  advanceLabel = 'Advance',
): { text: string; isAdvance: boolean; isZero: boolean } {
  if (balancePaise < 0) {
    return {
      text: `${advanceLabel} ${formatINR(Math.abs(balancePaise))}`,
      isAdvance: true,
      isZero: false,
    };
  }
  return {
    text: formatINR(balancePaise),
    isAdvance: false,
    isZero: balancePaise === 0,
  };
}

export function formatSpokenRupees(paise: number): string {
  const rupees = Math.round(Math.abs(paise) / 100);
  return inrIntegerFormatter.format(rupees);
}

/* ─── Integer-paise invariants (ported from v1 src/core/money.ts) ──────────
 * No floating-point arithmetic is ever performed on a balance, delta or amount.
 */

export type Paise = number;

export function assertPaise(value: number, label = 'value'): Paise {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label} must be an integer number of paise, got ${value}`);
  }
  return value;
}

export function addPaise(a: Paise, b: Paise): Paise {
  return assertPaise(assertPaise(a) + assertPaise(b), 'addPaise');
}

export function subPaise(a: Paise, b: Paise): Paise {
  return assertPaise(assertPaise(a) - assertPaise(b), 'subPaise');
}

export function negatePaise(a: Paise): Paise {
  return assertPaise(-assertPaise(a), 'negatePaise');
}

/** Human-readable rupee string, e.g. 40000 -> "400", 150 -> "1.5". */
export function formatPaise(paise: Paise): string {
  const p = assertPaise(paise);
  const sign = p < 0 ? '-' : '';
  const abs = Math.abs(p);
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;
  if (fraction === 0) return `${sign}${rupees}`;
  const frac = fraction % 10 === 0 ? String(fraction / 10) : String(fraction).padStart(2, '0');
  return `${sign}${rupees}.${frac}`;
}

/** Format paise for a WhatsApp/UPI URL where a plain decimal is required. */
export function paiseForUrl(paise: Paise): string {
  return formatPaise(paise).replace(/,/g, '');
}
