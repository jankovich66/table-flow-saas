import { CalendarEntry, calendarFile } from './calendar-file';

const entry: CalendarEntry = {
  restaurantName: 'Kafić; „Trg”',
  address: 'Trg kralja Milana 1, prizemlje',
  city: 'Niš',
  tableNumber: 5,
  startTime: '2027-01-15T18:00:00.000Z',
  endTime: '2027-01-15T19:30:00.000Z',
  code: '4958',
  token: 'x'.repeat(43),
};

describe('calendarFile', () => {
  const file = calendarFile(entry, 'https://primer.rs', new Date('2027-01-01T10:00:00Z'));
  const lines = file.replace(/\r\n /g, '').split('\r\n');

  it('vreme je u UTC obliku, a podsetnik sat ranije', () => {
    expect(lines).toContain('DTSTAMP:20270101T100000Z');
    expect(lines).toContain('DTSTART:20270115T180000Z');
    expect(lines).toContain('DTEND:20270115T193000Z');
    expect(lines).toContain('TRIGGER:-PT1H');
  });

  it('nosi kod i link, a posebni znakovi ne kvare fajl', () => {
    expect(lines).toContain('SUMMARY:Kafić\\; „Trg”\\, sto 5');
    expect(lines).toContain('LOCATION:Kafić\\; „Trg”\\, Trg kralja Milana 1\\, prizemlje\\, Niš');
    expect(lines).toContain(
      `DESCRIPTION:Kod za konobara: 49 58\\nhttps://primer.rs/reservations/manage/${entry.token}`,
    );
  });

  it('nijedan red nije duži od 75 bajtova', () => {
    const longest = Math.max(
      ...file.split('\r\n').map((line) => new TextEncoder().encode(line).length),
    );
    expect(longest).toBeLessThanOrEqual(75);
  });
});
