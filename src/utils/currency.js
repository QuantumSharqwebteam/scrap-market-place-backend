/**
 * Indian Rupee (INR) formatting for messages and API responses.
 * Amounts use Indian digit grouping (₹1,24,000.00).
 */

const isMissing = (value) => value === undefined || value === null || value === '' || Number.isNaN(Number(value));

/** e.g. ₹76,800.00 (or ₹76,800 without decimals) */
export const formatINR = (amount, includeDecimals = true) => {
  if (isMissing(amount)) return includeDecimals ? '₹0.00' : '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: includeDecimals ? 2 : 0,
    maximumFractionDigits: includeDecimals ? 2 : 0,
  })
    .format(Number(amount))
    .replace('INR', '₹')
    .trim();
};

/** e.g. ₹1.95/kg or ₹1,95,000.00/MT */
export const formatRate = (rate, unit = 'kg') => {
  if (isMissing(rate)) return `₹0.00/${unit}`;
  const grouped = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(rate));
  return `₹${grouped}/${unit}`;
};

/** Short form for big totals: ₹1.24 Cr, ₹12.50 L, otherwise the full amount */
export const formatINRCompact = (amount) => {
  if (isMissing(amount)) return '₹0';
  const value = Number(amount);
  const abs = Math.abs(value);
  if (abs >= 10_000_000) return `₹${(value / 10_000_000).toFixed(2)} Cr`;
  if (abs >= 100_000) return `₹${(value / 100_000).toFixed(2)} L`;
  return formatINR(value, false);
};
