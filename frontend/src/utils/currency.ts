const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/**
 * Formats integer paise into Indian Rupee currency string (e.g., 249900 -> "₹2,499").
 */
export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return inrFormatter.format(rupees);
}

/**
 * Converts a rupee numeric input string into integer paise (rounds to nearest integer).
 */
export function rupeesToPaise(input: string | number): number {
  const numeric = typeof input === 'number' ? input : Number(input);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return 0;
  }
  return Math.round(numeric * 100);
}

/**
 * Converts integer paise into a clean string for controlled rupee input fields.
 */
export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) {
    return '';
  }
  const rupees = paise / 100;
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}
