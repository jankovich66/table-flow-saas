import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcrypt';
import { NewAccountDto } from '../auth/dto/new-account.dto';
import { STAFF_ROLES } from '../auth/dto/auth.dto';
import { hashPin } from '../auth/pin-hash';
import { BCRYPT_ROUNDS } from '../auth/registration.service';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../common/prisma-errors';
import type { Prisma } from '../generated/prisma/client';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { StaffMemberDto } from './dto/staff-member.dto';

const MEMBER_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  createdAt: true,
  deactivatedAt: true,
  posPinHash: true,
} as const satisfies Prisma.UserSelect;

type MemberRow = Prisma.UserGetPayload<{ select: typeof MEMBER_FIELDS }>;

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async list(restaurantId: string): Promise<StaffMemberDto[]> {
    const members = await this.prisma.user.findMany({
      where: { restaurantId, role: { in: [...STAFF_ROLES] } },
      select: MEMBER_FIELDS,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return members.map(toMemberDto);
  }

  async create(
    restaurantId: string,
    { name, email, password }: NewAccountDto,
  ): Promise<StaffMemberDto> {
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    try {
      return toMemberDto(
        await this.prisma.user.create({
          data: {
            name,
            email,
            passwordHash,
            role: UserRole.STAFF,
            restaurantId,
          },
          select: MEMBER_FIELDS,
        }),
      );
    } catch (error) {
      throw isUniqueViolation(error)
        ? new ConflictException('Nalog sa ovom email adresom već postoji')
        : error;
    }
  }

  async setActive(
    restaurantId: string,
    id: string,
    active: boolean,
  ): Promise<StaffMemberDto> {
    const [member] = await this.prisma.user.updateManyAndReturn({
      where: ownStaff(restaurantId, id),
      // Bivši radnik oslobađa svoj PIN za druge.
      data: active
        ? { deactivatedAt: null }
        : { deactivatedAt: new Date(), posPinHash: null },
      select: MEMBER_FIELDS,
    });
    if (!member) {
      throw notFound();
    }
    return toMemberDto(member);
  }

  /** Vlasnik postavlja PIN konobarima i sebi, ali ne i drugom administratoru. */
  async setPin(
    restaurantId: string,
    adminId: string,
    id: string,
    pin: string | null,
  ): Promise<StaffMemberDto> {
    const [member] = await this.prisma.user
      .updateManyAndReturn({
        where: {
          id,
          restaurantId,
          deactivatedAt: null,
          OR: [{ role: UserRole.STAFF }, { id: adminId }],
        },
        data: { posPinHash: pin === null ? null : hashPin(restaurantId, pin) },
        select: MEMBER_FIELDS,
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error)
          ? new ConflictException('Ovaj PIN već koristi drugi radnik')
          : error;
      });
    if (!member) {
      throw notFound();
    }
    return toMemberDto(member);
  }

  async remove(restaurantId: string, id: string): Promise<void> {
    const { count } = await this.prisma.user
      .deleteMany({ where: ownStaff(restaurantId, id) })
      .catch((error: unknown) => {
        throw isForeignKeyViolation(error)
          ? new ConflictException(
              'Ovaj radnik ima račune, pa nalog ne može da se obriše. Deaktiviraj ga.',
            )
          : error;
      });
    if (count === 0) {
      throw notFound();
    }
  }
}

function toMemberDto({ posPinHash, ...member }: MemberRow): StaffMemberDto {
  return { ...member, hasPin: posPinHash !== null };
}

/** Samo STAFF svog restorana, pa admin ne može da ukine ni sebe ni drugog admina. */
function ownStaff(restaurantId: string, id: string) {
  return { id, restaurantId, role: UserRole.STAFF };
}

function notFound(): NotFoundException {
  return new NotFoundException('Radnik ne postoji u ovom lokalu');
}
