import { Prisma } from '../generated/prisma/client';

const UNIQUE_VIOLATION = 'P2002';
const FOREIGN_KEY_VIOLATION = 'P2003';

export const isUniqueViolation = (error: unknown) =>
  hasCode(error, UNIQUE_VIOLATION);

export const isForeignKeyViolation = (error: unknown) =>
  hasCode(error, FOREIGN_KEY_VIOLATION);

function hasCode(error: unknown, code: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
