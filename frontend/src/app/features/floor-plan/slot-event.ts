import { TableStatusChangedEvent } from '../../core/models/api.models';

export type EventRelevance =
  /** Isti termin: status iz događaja važi direktno. */
  | 'exact'
  /** Preklapa se, ali ne opisuje ceo izabrani termin. */
  | 'partial'
  | 'unrelated';

export function classifyEvent(
  event: Pick<TableStatusChangedEvent, 'startTime' | 'endTime'>,
  slotStart: string,
  slotEnd: string,
): EventRelevance {
  const [eventStart, eventEnd, start, end] = [
    event.startTime,
    event.endTime,
    slotStart,
    slotEnd,
  ].map((iso) => Date.parse(iso));
  if (eventStart === start && eventEnd === end) return 'exact';
  return eventStart < end && eventEnd > start ? 'partial' : 'unrelated';
}
