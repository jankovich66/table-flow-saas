export const MAX_WRONG_PINS = 5;
export const PIN_BLOCK_MS = 5 * 60_000;

/**
 * Pogrešni PIN-ovi po lokalu. Tačan PIN ne briše ranije greške, inače bi
 * konobar između svojih prijava mogao da pogađa tuđi PIN bez ograničenja.
 */
export class PinAttempts {
  private readonly wrong = new Map<string, number[]>();

  /** Beleži pokušaj unapred, da istovremeni zahtevi ne zaobiđu granicu. */
  start(restaurantId: string, now = Date.now()): boolean {
    const recent = (this.wrong.get(restaurantId) ?? []).filter(
      (time) => time > now - PIN_BLOCK_MS,
    );
    this.wrong.set(restaurantId, recent);
    if (recent.length >= MAX_WRONG_PINS) return false;
    recent.push(now);
    // Peti pokušaj zaključava na punih 5 minuta, bez obzira na starije.
    if (recent.length === MAX_WRONG_PINS) recent.fill(now);
    return true;
  }

  /** Pokušaj nije bio pogrešan PIN. */
  forgive(restaurantId: string): void {
    this.wrong.get(restaurantId)?.pop();
  }
}
