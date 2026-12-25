import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { EmptyAs, Trim } from '../../common/transforms';
import { IfSent } from '../../common/if-sent.decorator';
import { BookingMode, VenueType } from '../../generated/prisma/enums';
import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  NEW_RESTAURANT_DURATION_MINUTES,
} from '../../reservations/reservation-rules';
import {
  LastSeatingTime,
  TIME,
  VenueDescription,
  VenueImageUrl,
} from '../../restaurants/dto/venue-fields';
import { NewAccountDto } from './new-account.dto';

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

  @VenueDescription()
  @EmptyAs(undefined)
  description?: string;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME, { message: 'Početak radnog vremena mora biti u obliku HH:mm' })
  openingTime!: string;

  @ApiProperty({ example: '23:00', description: 'Može biti i posle ponoći' })
  @Matches(TIME, { message: 'Kraj radnog vremena mora biti u obliku HH:mm' })
  closingTime!: string;

  @LastSeatingTime()
  @EmptyAs(undefined)
  lastSeatingTime?: string;

  @ApiPropertyOptional({
    default: NEW_RESTAURANT_DURATION_MINUTES,
    minimum: MIN_DURATION_MINUTES,
    maximum: MAX_DURATION_MINUTES,
  })
  @IfSent()
  @IsInt()
  @Min(MIN_DURATION_MINUTES)
  @Max(MAX_DURATION_MINUTES)
  defaultReservationDurationMinutes?: number;

  @VenueImageUrl()
  @EmptyAs(undefined)
  imageUrl?: string;

  @ApiPropertyOptional({
    enum: VenueType,
    enumName: 'VenueType',
    default: VenueType.RESTAURANT,
  })
  @IfSent()
  @IsEnum(VenueType)
  venueType?: VenueType;

  @ApiPropertyOptional({
    enum: BookingMode,
    enumName: 'BookingMode',
    default: BookingMode.RESERVATIONS_AND_LIVE,
  })
  @IfSent()
  @IsEnum(BookingMode)
  bookingMode?: BookingMode;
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
