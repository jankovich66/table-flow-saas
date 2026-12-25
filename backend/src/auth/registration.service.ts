import { ConflictException, Injectable } from '@nestjs/common';
import { hash } from 'bcrypt';
import { isUniqueViolation } from '../common/prisma-errors';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { NEW_RESTAURANT_DURATION_MINUTES } from '../reservations/reservation-rules';
import { assertUsableHours } from '../restaurants/usable-hours';
import { AuthService } from './auth.service';
import { LoginResponseDto } from './dto/auth.dto';
import { RegisterRestaurantDto } from './dto/register-restaurant.dto';
import { freeSlug, slugify } from './slug';

export const BCRYPT_ROUNDS = 10;
const FIRST_ZONE = 'Glavna sala';
const SLUG_ATTEMPTS = 3;

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /** Otvara restoran sa vlasnikom i prvom zonom i odmah prijavljuje vlasnika. */
  async register(dto: RegisterRestaurantDto): Promise<LoginResponseDto> {
    const { lastSeatingTime = null, ...venue } = dto.restaurant;
    assertUsableHours(
      { ...venue, lastSeatingTime },
      venue.defaultReservationDurationMinutes ??
        NEW_RESTAURANT_DURATION_MINUTES,
    );
    await this.assertEmailFree(dto.owner.email);
    const passwordHash = await hash(dto.owner.password, BCRYPT_ROUNDS);

    for (let attempt = 1; ; attempt++) {
      try {
        const { id } = await this.create(dto, passwordHash);
        return await this.auth.openSession(id);
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        // Istovremena registracija je uzela email ili istu adresu stranice.
        await this.assertEmailFree(dto.owner.email);
        if (attempt === SLUG_ATTEMPTS) {
          throw error;
        }
      }
    }
  }

  /** Ugnežđen upis je jedna transakcija: nastaje sve ili ništa. */
  private async create(
    { owner, restaurant }: RegisterRestaurantDto,
    passwordHash: string,
  ): Promise<{ id: string }> {
    const base = slugify(restaurant.name);
    const similar = await this.prisma.restaurant.findMany({
      where: { slug: { startsWith: base } },
      select: { slug: true },
    });
    return this.prisma.user.create({
      data: {
        name: owner.name,
        email: owner.email,
        passwordHash,
        role: UserRole.ADMIN,
        restaurant: {
          create: {
            ...restaurant,
            slug: freeSlug(
              base,
              similar.map(({ slug }) => slug),
            ),
            zones: { create: { name: FIRST_ZONE } },
          },
        },
      },
      select: { id: true },
    });
  }

  private async assertEmailFree(email: string): Promise<void> {
    if (await this.prisma.user.findUnique({ where: { email } })) {
      throw new ConflictException('Nalog sa ovom email adresom već postoji');
    }
  }
}
