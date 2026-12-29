import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import {
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { hashPosKey, posKeyFrom } from './pos-key';

const WRONG_KEY_LIMIT = 20;
const WRONG_KEY_WINDOW_MS = 5 * 60_000;

interface PosKeyRequest extends Request {
  posRestaurantId?: string;
}

/** Propušta samo kasu sa važećim ključem lokala. */
@Injectable()
export class PosKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    @InjectThrottlerStorage() private readonly attempts: ThrottlerStorage,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<PosKeyRequest>();
    const key = posKeyFrom(request.headers.authorization);
    const restaurant =
      key &&
      (await this.prisma.restaurant.findUnique({
        where: { externalPosKeyHash: hashPosKey(key) },
        select: { id: true },
      }));
    if (!restaurant) {
      await this.reject(request.ip ?? '');
    } else {
      request.posRestaurantId = restaurant.id;
    }
    return true;
  }

  /** Broje se samo pogrešni ključevi, da ispravna kasa na istoj mreži radi. */
  private async reject(ip: string): Promise<never> {
    const { isBlocked } = await this.attempts.increment(
      `wrong-pos-key|${ip}`,
      WRONG_KEY_WINDOW_MS,
      WRONG_KEY_LIMIT,
      WRONG_KEY_WINDOW_MS,
      'wrong-pos-key',
    );
    if (isBlocked) {
      throw new HttpException(
        'Previše pogrešnih ključeva. Sačekaj 5 minuta.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    throw new UnauthorizedException(
      'Ključ kase ne važi. Napravi nov u podešavanjima lokala.',
    );
  }
}

/** Ide posle PosKeyGuard-a: pozivi se broje po lokalu, a ne po IP adresi. */
@Injectable()
export class PosKeyThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(request: PosKeyRequest): Promise<string> {
    return Promise.resolve(request.posRestaurantId!);
  }
}

/** ID lokala kome ključ pripada. */
export const PosRestaurantId = createParamDecorator(
  (_: unknown, context: ExecutionContext): string =>
    context.switchToHttp().getRequest<PosKeyRequest>().posRestaurantId!,
);
