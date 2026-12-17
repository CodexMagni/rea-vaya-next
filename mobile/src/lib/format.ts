// Money arrives from the API as text ("22.65"). Keep it as text or cents; never
// do arithmetic on floating-point rands.

export function toCents(text: string): number | null {
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function rand(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}R${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** Times are stored in UTC and shown in Johannesburg time (UTC+2, no daylight saving). */
const SAST_OFFSET_MS = 2 * 60 * 60 * 1000;
const local = (iso: string) => new Date(new Date(iso).getTime() + SAST_OFFSET_MS);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function time(iso: string): string {
  const d = local(iso);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function day(iso: string, withYear = false): string {
  const d = local(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ''}`;
}

export function greeting(now = new Date()): string {
  const hour = local(now.toISOString()).getUTCHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
