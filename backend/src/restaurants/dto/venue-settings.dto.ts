import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { NewRestaurantDto } from '../../auth/dto/register-restaurant.dto';
import { IfSent } from '../../common/if-sent.decorator';
import { EmptyAs } from '../../common/transforms';
import { PosMode } from '../../generated/prisma/enums';
import { RestaurantDto } from './restaurant.dto';
import {
  LastSeatingTime,
  VenueDescription,
  VenueImageUrl,
} from './venue-fields';

/** Menjaju se samo poslata polja; null je dozvoljen samo gde ga polje navodi. */
export class UpdateVenueSettingsDto extends PartialType(
  OmitType(NewRestaurantDto, ['description', 'lastSeatingTime', 'imageUrl']),
  { skipNullProperties: false },
) {
  @VenueDescription()
  @EmptyAs(null)
  description?: string | null;

  @LastSeatingTime()
  @EmptyAs(null)
  lastSeatingTime?: string | null;

  @VenueImageUrl()
  @EmptyAs(null)
  imageUrl?: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    required: false,
    minimum: 5,
    maximum: 120,
    description: 'Koliko se sto čuva gostu koji kasni; null isključuje No-Show',
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  noShowGraceMinutes?: number | null;

  @ApiProperty({ required: false })
  @IfSent()
  @IsBoolean()
  qrCheckInEnabled?: boolean;

  @ApiProperty({ required: false, enum: PosMode, enumName: 'PosMode' })
  @IfSent()
  @IsEnum(PosMode)
  posMode?: PosMode;
}

export class VenueSettingsDto extends RestaurantDto {
  @ApiProperty({ type: Number, nullable: true, example: 15 })
  noShowGraceMinutes!: number | null;

  @ApiProperty({ description: 'Gost sam potvrđuje dolazak QR kodom na stolu' })
  qrCheckInEnabled!: boolean;

  @ApiProperty({ enum: PosMode, enumName: 'PosMode' })
  posMode!: PosMode;

  @ApiProperty({ description: 'Postoji ključ za spoljnu kasu' })
  externalPosKeyActive!: boolean;

  @ApiProperty({ type: Date, nullable: true })
  externalPosLastSyncAt!: Date | null;

  @ApiProperty({ description: 'Potvrđene rezervacije koje tek predstoje' })
  upcomingReservations!: number;

  @ApiProperty({ description: 'Koliko njih ne staje u radno vreme' })
  upcomingOutsideHours!: number;
}
