import {
  normalizeBusinessHours,
  normalizeImages,
  normalizePackages,
  normalizeServiceTypes,
  toMillis,
  weekdayIndex,
} from '../src/utils/companyProfile';

const at = (hour: number, minute = 0) => new Date(2026, 0, 5, hour, minute);

describe('company profile normalizers', () => {
  it('reads every timestamp shape the listing has stored', () => {
    const date = at(9);
    expect(toMillis(date)).toBe(date.getTime());
    expect(toMillis({toDate: () => date})).toBe(date.getTime());
    expect(toMillis({_seconds: date.getTime() / 1000})).toBe(date.getTime());
    expect(toMillis({seconds: date.getTime() / 1000})).toBe(date.getTime());
    expect(toMillis(date.getTime())).toBe(date.getTime());
    expect(toMillis(null)).toBeNull();
    expect(toMillis('not a date')).toBeNull();
  });

  it('builds a Monday-first week; unchecked or missing days are closed', () => {
    const week = normalizeBusinessHours([
      {day: 'Tue', checked: true, fromTime: at(9), toTime: at(17, 30)},
      {day: 'Mon', checked: false, fromTime: at(9), toTime: at(17)},
      {day: 'Saturday', checked: true},
    ]);
    expect(week.map(day => day.day)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
    expect(week[0].hours).toBeNull();
    expect(week[1].hours).toBe('9:00 AM – 5:30 PM');
    expect(week[5].hours).toBe('Open');
    expect(
      normalizeBusinessHours(undefined).every(day => day.hours === null),
    ).toBe(true);
  });

  it('cleans packages (names, prices, details)', () => {
    expect(
      normalizePackages([
        {name: ' Basic ', price: 120, details: ' Floors '},
        {price: '$80'},
        {name: 'Quote', price: ''},
        null,
      ]),
    ).toEqual([
      {name: 'Basic', price: '$120', details: 'Floors'},
      {name: 'Package 2', price: '$80', details: ''},
      {name: 'Quote', price: null, details: ''},
    ]);
    expect(normalizePackages('bad')).toEqual([]);
  });

  it('maps service ids to the shared catalogue and drops unknown ones', () => {
    expect(
      normalizeServiceTypes(['44', 11, 'zzz']).map(item => item.name),
    ).toEqual(['Residential Cleaning', 'Window Cleaning']);
  });

  it('keeps only web image URLs', () => {
    expect(
      normalizeImages(['https://a/1.jpg', '', 5, 'file:///x.jpg']),
    ).toEqual(['https://a/1.jpg']);
  });

  it('counts weekdays from Monday', () => {
    expect(weekdayIndex(new Date(2026, 0, 5).getTime())).toBe(0); // Monday
    expect(weekdayIndex(new Date(2026, 0, 11).getTime())).toBe(6); // Sunday
  });
});
