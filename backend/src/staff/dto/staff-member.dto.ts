import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { STAFF_ROLES } from '../../auth/dto/auth.dto';
import type { UserRole } from '../../generated/prisma/enums';

export class StaffMemberDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: STAFF_ROLES })
  role!: UserRole;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  deactivatedAt!: Date | null;
}

export class UpdateStaffMemberDto {
  @ApiProperty({ description: 'false ukida pristup bez brisanja naloga' })
  @IsBoolean()
  active!: boolean;
}
