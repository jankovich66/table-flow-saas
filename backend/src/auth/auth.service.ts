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
  restaurant: { select: { id: true, name: true, slug: true } },
} as const;

type Account = User & { restaurant: StaffRestaurantDto | null };

interface TokenPayload {
  sub: string;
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
        'Nalog je deaktiviran. Obrati se administratoru restorana.',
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

  private async createSession(account: Account): Promise<LoginResponseDto> {
    const user = toStaffUser(account);
    if (!user) {
      throw new ForbiddenException('Ovaj nalog nije povezan sa restoranom');
    }

    const payload: TokenPayload = { sub: user.id };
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
    });
    const user = account && toStaffUser(account);
    if (!user) {
      throw new UnauthorizedException('Nalog više nema pristup');
    }
    return user;
  }
}

function toStaffUser(account: Account): StaffUserDto | null {
  const { id, email, name, role, restaurant, deactivatedAt } = account;
  const staffRole: StaffRole | undefined = STAFF_ROLES.find((r) => r === role);
  return staffRole && restaurant && !deactivatedAt
    ? { id, email, name, role: staffRole, restaurant }
    : null;
}
