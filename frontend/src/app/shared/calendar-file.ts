import { formatCode } from '../core/reservation-code';

export interface CalendarEntry {
  restaurantName: string;
  address: string;
  city: string;
  tableNumber: number;
  startTime: string;
  endTime: string;
  code: string;
  /** Lični link gosta; ujedno prepoznaje isti događaj pri ponovnom dodavanju. */
  token: string;
}

/** Događaj u iCalendar formatu, koji otvaraju iPhone, Android i računari. */
export function calendarFile(entry: CalendarEntry, origin: string, now = new Date()): string {
  const place = `${entry.restaurantName}, ${entry.address}, ${entry.city}`;
  const link = `${origin}/reservations/manage/${entry.token}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Table Flow//SR',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${entry.token}@table-flow`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(new Date(entry.startTime))}`,
    `DTEND:${stamp(new Date(entry.endTime))}`,
    `SUMMARY:${escape(`${entry.restaurantName}, sto ${entry.tableNumber}`)}`,
    `LOCATION:${escape(place)}`,
    `DESCRIPTION:${escape(`Kod za konobara: ${formatCode(entry.code)}\n${link}`)}`,
    `URL:${link}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Rezervacija za sat vremena',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}

export function downloadCalendar(entry: CalendarEntry): void {
  const file = new Blob([calendarFile(entry, location.origin)], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'rezervacija.ics';
  link.click();
  // Safari čita fajl tek posle klika.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function escape(text: string): string {
  return text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
}

/** Red sme da ima najviše 75 bajtova; nastavak počinje razmakom. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const rows: string[] = [];
  let row = '';
  for (const character of line) {
    if (encoder.encode(row + character).length > 75) {
      rows.push(row);
      row = ' ';
    }
    row += character;
  }
  return [...rows, row].join('\r\n');
}
