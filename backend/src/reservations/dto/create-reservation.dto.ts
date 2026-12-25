import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsInstant } from '../../common/is-instant.decorator';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../reservation-rules';

const PHONE_PATTERN = /^\+?[0-9][0-9 ()/-]{5,19}$/;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

class TableRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  restaurantId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  tableId!: string;

  @ApiProperty({ minimum: 1, example: 2 })
  @IsInt()
  @Min(1)
  guestCount!: number;

  @ApiPropertyOptional({
    description: 'Bez vrednosti važi podrazumevano trajanje restorana',
    minimum: MIN_DURATION_MINUTES,
    maximum: MAX_DURATION_MINUTES,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  durationMinutes?: number;
}

export class HoldReservationDto extends TableRequestDto {
  @ApiProperty({ format: 'date-time', example: '2027-01-15T19:00:00+01:00' })
  @IsInstant()
  startTime!: string;
}

export class WalkInReservationDto extends TableRequestDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  guestName?: string;

  @ApiPropertyOptional({ example: '+381 60 123 4567' })
  @Transform(trim)
  @IsOptional()
  @Matches(PHONE_PATTERN)
  guestPhone?: string;
}

export class ConfirmReservationDto {
  @ApiProperty({ maxLength: 100, example: 'Petar Petrović' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  guestName!: string;

  @ApiProperty({ example: '+381 60 123 4567' })
  @Transform(trim)
  @Matches(PHONE_PATTERN)
  guestPhone!: string;

  @ApiPropertyOptional({
    minimum: 1,
    description: 'Menja broj osoba izabran pri zaključavanju',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  guestCount?: number;
}
