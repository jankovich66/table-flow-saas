import { applyDecorators } from '@nestjs/common';
import { IsISO8601, Matches } from 'class-validator';

/** ISO 8601 datum i vreme sa obaveznom vremenskom zonom (Z ili ±HH:mm). */
export function IsInstant(): PropertyDecorator {
  return applyDecorators(
    IsISO8601({ strict: true }),
    Matches(/T.+(Z|[+-]\d{2}:\d{2})$/, {
      message:
        '$property mora da sadrži vreme i vremensku zonu, npr. 2026-01-15T19:00:00Z',
    }),
  );
}
