import { ValidateIf } from 'class-validator';

/** Kao IsOptional, ali izričit null nije dozvoljen. */
export const IfSent = () =>
  ValidateIf((_: object, value: unknown) => value !== undefined);
