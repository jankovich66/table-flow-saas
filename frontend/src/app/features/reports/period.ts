import { addDays, toLocal } from '../../core/time/local-time';

export type Preset = 'today' | 'yesterday' | 'week' | 'month';

export interface Period {
  from: string;
  to: string;
}

export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'today', label: 'Danas' },
  { id: 'yesterday', label: 'Juče' },
  { id: 'week', label: 'Poslednjih 7 dana' },
  { id: 'month', label: 'Ovaj mesec' },
];

/** Do otvaranja još traje jučerašnji radni dan, ako lokal radi posle ponoći. */
export function businessDate(now: Date, dayStartsAt: string): string {
  const { date, time } = toLocal(now);
  return time < dayStartsAt ? addDays(date, -1) : date;
}

export function periodOf(preset: Preset, today: string): Period {
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'week':
      return { from: addDays(today, -6), to: today };
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today };
  }
}

/** "2027-01-05" -> "5. 1. 2027." */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day}. ${month}. ${year}.`;
}
