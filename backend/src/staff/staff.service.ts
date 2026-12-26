import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcrypt';
import { NewAccountDto } from '../auth/dto/new-account.dto';
import { STAFF_ROLES } from '../auth/dto/auth.dto';
import { BCRYPT_ROUNDS } from '../auth/registration.service';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '../common/prisma-errors';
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
} as const;

@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  list(restaurantId: string): Promise<StaffMemberDto[]> {
    return this.prisma.user.findMany({
      where: { restaurantId, role: { in: [...STAFF_ROLES] } },
      select: MEMBER_FIELDS,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
  }

  async create(
    restaurantId: string,
    { name, email, password }: NewAccountDto,
  ): Promise<StaffMemberDto> {
    const passwordHash = await hash(password, BCRYPT_ROUNDS);
    try {
      return await this.prisma.user.create({
        data: { name, email, passwordHash, role: UserRole.STAFF, restaurantId },
        select: MEMBER_FIELDS,
      });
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
      data: { deactivatedAt: active ? null : new Date() },
      select: MEMBER_FIELDS,
    });
    if (!member) {
      throw notFound();
    }
    return member;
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

/** Samo STAFF svog restorana, pa admin ne može da ukine ni sebe ni drugog admina. */
function ownStaff(restaurantId: string, id: string) {
  return { id, restaurantId, role: UserRole.STAFF };
}

function notFound(): NotFoundException {
  return new NotFoundException('Radnik ne postoji u ovom lokalu');
}
