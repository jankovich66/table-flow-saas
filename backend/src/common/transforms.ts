import { Transform } from 'class-transformer';

const text = (change: (value: string) => string) =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? change(value) : value,
  );

export const Trim = () => text((value) => value.trim());

/** Email se čuva i traži malim slovima. */
export const NormalizeEmail = () => text((value) => value.trim().toLowerCase());
