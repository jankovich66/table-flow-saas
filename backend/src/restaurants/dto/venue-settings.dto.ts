import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { NewRestaurantDto } from '../../auth/dto/register-restaurant.dto';
import { EmptyAs } from '../../common/transforms';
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
}

export class VenueSettingsDto extends RestaurantDto {
  @ApiProperty({ description: 'Potvrđene rezervacije koje tek predstoje' })
  upcomingReservations!: number;

  @ApiProperty({ description: 'Koliko njih ne staje u radno vreme' })
  upcomingOutsideHours!: number;
}
