import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { NormalizeEmail } from '../../common/transforms';
import { PosMode, UserRole } from '../../generated/prisma/enums';

export const STAFF_ROLES = [UserRole.ADMIN, UserRole.STAFF] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export class LoginDto {
  @ApiProperty({ example: 'osoblje.kafana@tableflow.rs' })
  @NormalizeEmail()
  @IsEmail()
  email!: string;

  @ApiProperty({ format: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}

export class StaffRestaurantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ enum: PosMode, enumName: 'PosMode' })
  posMode!: PosMode;
}

export class StaffUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: STAFF_ROLES })
  role!: StaffRole;

  @ApiProperty({ type: StaffRestaurantDto })
  restaurant!: StaffRestaurantDto;

  @ApiProperty({
    description:
      'Prijavljen PIN-om: samo kasa i konobar panel, bez stranica za administratora',
  })
  posOnly!: boolean;
}

export class LoginResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  expiresAt!: Date;

  @ApiProperty({ type: StaffUserDto })
  user!: StaffUserDto;
}
