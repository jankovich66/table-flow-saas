import { Transform } from 'class-transformer';

const text = (change: (value: string) => string | null | undefined) =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? change(value) : value,
  );

export const Trim = () => text((value) => value.trim());

/** Email se čuva i traži malim slovima. */
export const NormalizeEmail = () => text((value) => value.trim().toLowerCase());

/** Prazno polje iz forme: `undefined` kao da nije poslato, `null` briše vrednost. */
export const EmptyAs = (empty: null | undefined) =>
  text((value) => value.trim() || empty);
