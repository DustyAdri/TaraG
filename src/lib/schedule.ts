// Contribution schedule math, shared by the server and the calendar.
import type { Frequency } from "./fundTypes";
import { parseDate, toISO } from "./format";

const MAX_PAYMENTS = 600;

function addPeriods(start: Date, frequency: Frequency, k: number): Date {
  if (frequency === "Weekly") return new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7 * k);
  // Monthly: keep the same day of the month, clamped for short months (Jan 31 → Feb 28).
  const month = start.getMonth() + k;
  const lastDay = new Date(start.getFullYear(), month + 1, 0).getDate();
  return new Date(start.getFullYear(), month, Math.min(start.getDate(), lastDay));
}

/** Every scheduled contribution date from the start date up to (not including) the trip date. */
export function paymentDates(startDate: string, frequency: Frequency, targetDate: string): string[] {
  const start = parseDate(startDate);
  const end = parseDate(targetDate);
  const dates: string[] = [];
  for (let k = 0; k < MAX_PAYMENTS; k++) {
    const d = addPeriods(start, frequency, k);
    if (d >= end) break;
    dates.push(toISO(d));
  }
  return dates;
}

/** The scheduled dates on or after `today` (ISO strings compare correctly as text). */
export const upcomingPaymentDates = (startDate: string, frequency: Frequency, targetDate: string, today: string) =>
  paymentDates(startDate, frequency, targetDate).filter((d) => d >= today);

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar date in YYYY-MM-DD form. */
export function isValidISODate(s: unknown): s is string {
  if (typeof s !== "string" || !ISO_DATE.test(s)) return false;
  return toISO(parseDate(s)) === s;
}
