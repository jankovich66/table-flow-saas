import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/transforms';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  NEW_RESTAURANT_DURATION_MINUTES,
} from '../../reservations/reservation-rules';
import { NewAccountDto } from './new-account.dto';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Prazno polje iz forme je isto što i izostavljeno. */
const EmptyAsMissing = () =>
  Transform(({ value }: { value: unknown }) => {
    const text = typeof value === 'string' ? value.trim() : value;
    return text === '' ? undefined : text;
  });

export class NewRestaurantDto {
  @ApiProperty({ maxLength: 80, example: 'Kafana Kod Mosta' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ maxLength: 60, example: 'Novi Sad' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  city!: string;

  @ApiProperty({ maxLength: 120 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  address!: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @EmptyAsMissing()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME, { message: 'Početak radnog vremena mora biti u obliku HH:mm' })
  openingTime!: string;

  @ApiProperty({ example: '23:00', description: 'Može biti i posle ponoći' })
  @Matches(TIME, { message: 'Kraj radnog vremena mora biti u obliku HH:mm' })
  closingTime!: string;

  @ApiPropertyOptional({ example: '22:00' })
  @EmptyAsMissing()
  @IsOptional()
  @Matches(TIME, { message: 'Poslednji prijem mora biti u obliku HH:mm' })
  lastSeatingTime?: string;

  @ApiPropertyOptional({
    default: NEW_RESTAURANT_DURATION_MINUTES,
    minimum: MIN_DURATION_MINUTES,
    maximum: MAX_DURATION_MINUTES,
  })
  @IsOptional()
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  defaultReservationDurationMinutes?: number;

  @ApiPropertyOptional({ format: 'uri', description: 'Samo https' })
  @EmptyAsMissing()
  @IsOptional()
  @MaxLength(500)
  @IsUrl(
    { protocols: ['https'], require_protocol: true },
    { message: 'Link slike mora biti ispravna https adresa' },
  )
  imageUrl?: string;
}

export class RegisterRestaurantDto {
  @ApiProperty({ type: NewAccountDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => NewAccountDto)
  owner!: NewAccountDto;

  @ApiProperty({ type: NewRestaurantDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => NewRestaurantDto)
  restaurant!: NewRestaurantDto;
}
