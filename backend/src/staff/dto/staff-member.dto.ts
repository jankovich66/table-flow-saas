import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, Matches, ValidateIf } from 'class-validator';
import { STAFF_ROLES } from '../../auth/dto/auth.dto';
import { PIN_FORMAT } from '../../auth/pin-hash';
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

  @ApiProperty({ description: 'Sam PIN server nikad ne vraća' })
  hasPin!: boolean;
}

export class SetPinDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: '4821',
    description: 'null uklanja PIN',
  })
  @ValidateIf((dto: SetPinDto) => dto.pin !== null)
  @Matches(PIN_FORMAT, { message: 'PIN mora imati tačno 4 cifre' })
  pin!: string | null;
}

export class UpdateStaffMemberDto {
  @ApiProperty({ description: 'false ukida pristup bez brisanja naloga' })
  @IsBoolean()
  active!: boolean;
}
