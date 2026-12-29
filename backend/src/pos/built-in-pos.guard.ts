import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { StaffRequest } from '../auth/staff.guard';
import { PosMode } from '../generated/prisma/enums';

/** Ide posle StaffGuard-a: naša kasa ne radi u lokalu koji koristi svoju. */
@Injectable()
export class BuiltInPosGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { staff } = context.switchToHttp().getRequest<StaffRequest>();
    if (staff?.restaurant.posMode !== PosMode.BUILT_IN) {
      throw externalPosException();
    }
    return true;
  }
}

export function externalPosException(): ConflictException {
  return new ConflictException(
    'Lokal koristi svoju kasu, pa se računi vode u njoj.',
  );
}
