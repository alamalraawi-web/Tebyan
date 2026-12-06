// Calendar dates shared by bookings and reports. Keep them independent of the device timezone.
export const BUSINESS_TIME_ZONE = 'Asia/Riyadh';

const calendarFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
});

export function businessDate(value = Date.now()) {
  if (value === null || value === '') return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : '';
  }
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const parts = Object.fromEntries(calendarFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function businessDayStart(value = Date.now()) {
  const day = businessDate(value);
  // Riyadh uses UTC+03:00 throughout the year.
  return day ? new Date(`${day}T00:00:00+03:00`) : new Date(NaN);
}

export function startOfBusinessPeriod(period, value = Date.now()) {
  const day = businessDate(value);
  if (!day) return new Date(NaN);
  const calendar = new Date(`${day}T12:00:00Z`);
  if (period === 'week') calendar.setUTCDate(calendar.getUTCDate() - calendar.getUTCDay());
  if (period === 'month') calendar.setUTCDate(1);
  if (period === 'quarter') {
    // The existing report option means the latest three calendar months, including the current month.
    calendar.setUTCDate(1);
    calendar.setUTCMonth(calendar.getUTCMonth() - 2);
  }
  return businessDayStart(calendar.toISOString().slice(0, 10));
}
