import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsInstant } from '../../common/is-instant.decorator';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
} from '../../reservations/reservation-rules';

export class ListRestaurantsQueryDto {
  @ApiPropertyOptional({ description: 'Tačan naziv grada', example: 'Niš' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional({ description: 'Deo naziva ili opisa' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class AvailabilityQueryDto {
  @ApiProperty({
    format: 'date-time',
    description: 'ISO vreme sa zonom; znak + u URL-u mora biti %2B',
    example: '2027-01-15T18:00:00Z',
  })
  @IsInstant()
  dateTime!: string;

  @ApiPropertyOptional({
    description: 'Bez vrednosti važi podrazumevano trajanje restorana',
    minimum: MIN_DURATION_MINUTES,
    maximum: MAX_DURATION_MINUTES,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  durationMinutes?: number;
}
