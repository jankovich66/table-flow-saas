import type { ValidationError } from '@nestjs/common';

/**
 * Poruke za sva polja, i ugnježdena. Putanja se dodaje samo podrazumevanim
 * porukama koje počinju imenom polja („tables.0.x must be…“); naše poruke su
 * već cele rečenice i prikazuju se korisniku.
 */
export function validationMessages(
  errors: ValidationError[],
  path = '',
): string[] {
  return errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}).map((message) =>
      message.startsWith(`${error.property} `) ? path + message : message,
    ),
    ...validationMessages(error.children ?? [], `${path}${error.property}.`),
  ]);
}
