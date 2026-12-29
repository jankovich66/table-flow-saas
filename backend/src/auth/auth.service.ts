import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcrypt';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  LoginDto,
  LoginResponseDto,
  STAFF_ROLES,
  StaffRestaurantDto,
  StaffRole,
  StaffUserDto,
} from './dto/auth.dto';

export const SESSION_HOURS = 12;

const WITH_RESTAURANT = {
  restaurant: { select: { id: true, name: true, slug: true, posMode: true } },
} as const;

type Account = User & { restaurant: StaffRestaurantDto | null };

interface TokenPayload {
  sub: string;
  /** Prijava PIN-om */
  pos?: true;
}

@Injectable()
export class AuthService {
  /** Poredi se i za nepostojeći email, da trajanje odgovora ne oda naloge. */
  private readonly unknownUserHash = hash('nepostojeci-nalog', 10);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login({ email, password }: LoginDto): Promise<LoginResponseDto> {
    const account = await this.prisma.user.findUnique({
      where: { email },
      include: WITH_RESTAURANT,
    });
    const matches = await compare(
      password,
      account?.passwordHash ?? (await this.unknownUserHash),
    );
    if (!account || !matches) {
      throw new UnauthorizedException('Pogrešan email ili lozinka');
    }
    if (account.deactivatedAt) {
      throw new ForbiddenException(
        'Nalog je deaktiviran. Obrati se administratoru lokala.',
      );
    }
    return this.createSession(account);
  }

  /** Prijavljuje nalog koji je upravo napravljen. */
  async openSession(userId: string): Promise<LoginResponseDto> {
    return this.createSession(
      await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        include: WITH_RESTAURANT,
      }),
    );
  }

  /** Prijava PIN-om na već prijavljenoj kasi istog lokala. */
  async openPosSession(
    restaurantId: string,
    posPinHash: string,
  ): Promise<LoginResponseDto | null> {
    const account = await this.prisma.user.findUnique({
      where: { restaurantId_posPinHash: { restaurantId, posPinHash } },
      include: WITH_RESTAURANT,
    });
    return account && !account.deactivatedAt
      ? this.createSession(account, true)
      : null;
  }

  private async createSession(
    account: Account,
    posOnly = false,
  ): Promise<LoginResponseDto> {
    const user = toStaffUser(account, posOnly);
    if (!user) {
      throw new ForbiddenException('Ovaj nalog nije povezan sa lokalom');
    }

    const payload: TokenPayload = {
      sub: user.id,
      ...(posOnly && { pos: true }),
    };
    return {
      accessToken: await this.jwt.signAsync(payload),
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
      user,
    };
  }

  /** Nalog se čita iz baze pri svakom zahtevu, pa ukinut pristup važi odmah. */
  async authenticate(token: string): Promise<StaffUserDto> {
    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token);
    } catch {
      throw new UnauthorizedException('Prijava je istekla ili nije ispravna');
    }
    const account = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: WITH_RESTAURANT,
      omit: { posPinHash: false },
    });
    // Uklonjen PIN prekida i prijave koje su njime otvorene.
    const user =
      account && (!payload.pos || account.posPinHash)
        ? toStaffUser(account, !!payload.pos)
        : null;
    if (!user) {
      throw new UnauthorizedException('Nalog više nema pristup');
    }
    return user;
  }
}

function toStaffUser(account: Account, posOnly: boolean): StaffUserDto | null {
  const { id, email, name, role, restaurant, deactivatedAt } = account;
  const staffRole: StaffRole | undefined = STAFF_ROLES.find((r) => r === role);
  return staffRole && restaurant && !deactivatedAt
    ? { id, email, name, role: staffRole, restaurant, posOnly }
    : null;
}
