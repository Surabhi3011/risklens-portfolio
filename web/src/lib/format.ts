// Display formatting (en-GB).

const gbpFull = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

/** £924.4k style; used for headline figures. Not Intl compact notation: its output varies with the runtime's ICU version. */
export function formatGbpCompact(n: number): string {
  const units = ['', 'k', 'm', 'bn'];
  const round1 = (x: number): number => Math.round(x * 10) / 10;
  let value = Math.abs(n);
  let i = 0;
  // Compare the rounded value, so 999,950 becomes £1m rather than £1000k.
  while (round1(value) >= 1000 && i < units.length - 1) {
    value /= 1000;
    i += 1;
  }
  return `${n < 0 ? '-' : ''}£${String(round1(value))}${units[i] ?? ''}`;
}
export const formatGbp = (n: number): string => gbpFull.format(n);
export const formatInt = (n: number): string => int.format(n);
export const formatPct = (n: number): string => `${n.toFixed(0)}%`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** ISO date to "24 Mar 2028". Not Intl: some runtimes write "Sept", and a Date could shift the day by timezone. */
export function formatDate(iso: string): string {
  const [y = '', m, d] = iso.slice(0, 10).split('-');
  return `${String(Number(d))} ${MONTHS[Number(m) - 1] ?? ''} ${y}`;
}
