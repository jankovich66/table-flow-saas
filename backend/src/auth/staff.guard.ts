import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { UserRole } from '../generated/prisma/enums';
import { AuthService } from './auth.service';
import type { StaffUserDto } from './dto/auth.dto';

export interface StaffRequest extends Request {
  staff?: StaffUserDto;
}

/** Propušta samo prijavljenog ADMIN ili STAFF korisnika sa restoranom. */
@Injectable()
export class StaffGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<StaffRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Potrebna je prijava');
    }
    request.staff = await this.auth.authenticate(token);
    return true;
  }
}

/** Propušta samo ADMIN korisnika; ostalo osoblje dobija 403. */
@Injectable()
export class AdminGuard extends StaffGuard {
  override async canActivate(context: ExecutionContext): Promise<boolean> {
    await super.canActivate(context);
    const { staff } = context.switchToHttp().getRequest<StaffRequest>();
    if (staff?.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        'Ova radnja je dozvoljena samo administratoru',
      );
    }
    // Četiri cifre nisu dovoljne za izveštaje, cenovnik, tim i podešavanja.
    if (staff.posOnly) {
      throw new ForbiddenException(
        'Za ovu radnju se prijavi email adresom i lozinkom',
      );
    }
    return true;
  }
}

/** Prijavljeni radnik; radi samo uz StaffGuard. */
export const CurrentStaff = createParamDecorator(
  (_: unknown, context: ExecutionContext): StaffUserDto => {
    const { staff } = context.switchToHttp().getRequest<StaffRequest>();
    if (!staff) {
      throw new Error('CurrentStaff zahteva StaffGuard');
    }
    return staff;
  },
);
