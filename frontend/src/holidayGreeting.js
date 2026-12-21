function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayYmdLocal(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseYmd(todayYmd) {
  const raw = String(todayYmd ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const year = parseInt(raw.slice(0, 4), 10);
  const month = parseInt(raw.slice(5, 7), 10);
  const day = parseInt(raw.slice(8, 10), 10);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day, raw };
}

function newYearGreeting(year) {
  return {
    kind: 'newyear',
    title: `Happy New Year ${year}`,
    message: 'Wishing everyone a successful and prosperous year ahead.',
  };
}

/**
 * Holiday greeting window (local calendar):
 * - Christmas: 1–25 December
 * - New Year: 26 December through 2 January
 * - Hidden from 3 January, and outside this season
 *
 * @returns {{ kind: 'christmas' | 'newyear', title: string, message: string } | null}
 */
export function getHolidayGreeting(todayYmd = todayYmdLocal()) {
  const parsed = parseYmd(todayYmd);
  if (!parsed) return null;
  const { year, month, day } = parsed;

  if (month === 12 && day >= 1 && day <= 25) {
    return {
      kind: 'christmas',
      title: 'Merry Christmas',
      message: 'Wishing all of you a joyful Christmas filled with peace and happiness.',
    };
  }

  const isNewYear = (month === 12 && day >= 26) || (month === 1 && day >= 1 && day <= 2);
  if (isNewYear) {
    return newYearGreeting(month === 1 ? year : year + 1);
  }

  return null;
}

/** True from 1 December through 2 January, matching the holiday greeting window. */
export function isHolidaySeason(todayYmd = todayYmdLocal()) {
  return getHolidayGreeting(todayYmd) != null;
}
