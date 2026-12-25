import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import type { StaffUserDto } from './dto/auth.dto';

interface StaffRequest extends Request {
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
