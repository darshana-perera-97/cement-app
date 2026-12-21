import { getHolidayGreeting, isHolidaySeason } from './holidayGreeting';

describe('holiday greeting window', () => {
  test('shows Christmas wishes through 25 December', () => {
    expect(getHolidayGreeting('2026-12-01')?.kind).toBe('christmas');
    expect(getHolidayGreeting('2026-12-21')?.kind).toBe('christmas');
    expect(getHolidayGreeting('2026-12-25')?.kind).toBe('christmas');
    expect(getHolidayGreeting('2026-12-25')?.title).toBe('Merry Christmas');
  });

  test('switches to New Year wishes from 26 December through 2 January', () => {
    expect(getHolidayGreeting('2026-12-26')).toEqual({
      kind: 'newyear',
      title: 'Happy New Year 2027',
      message: 'Wishing everyone a successful and prosperous year ahead.',
    });
    expect(getHolidayGreeting('2026-12-31')?.kind).toBe('newyear');
    expect(getHolidayGreeting('2027-01-01')?.title).toBe('Happy New Year 2027');
    expect(getHolidayGreeting('2027-01-02')?.kind).toBe('newyear');
  });

  test('hides the banners from 3 January', () => {
    expect(getHolidayGreeting('2027-01-03')).toBeNull();
    expect(getHolidayGreeting('2027-01-04')).toBeNull();
    expect(getHolidayGreeting('2026-11-30')).toBeNull();
    expect(getHolidayGreeting('2026-06-15')).toBeNull();
  });

  test('keeps the holiday season through 2 January and ends on 3 January', () => {
    expect(isHolidaySeason('2026-12-21')).toBe(true);
    expect(isHolidaySeason('2027-01-02')).toBe(true);
    expect(isHolidaySeason('2027-01-03')).toBe(false);
    expect(isHolidaySeason('2027-01-04')).toBe(false);
  });
});
