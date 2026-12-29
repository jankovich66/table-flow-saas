import { ApiProperty } from '@nestjs/swagger';
import { LayoutFixtureDto } from '../../floor-layout/dto/floor-layout.dto';
import {
  BookingMode,
  TableShape,
  VenueType,
} from '../../generated/prisma/enums';
import { TableStatus } from '../../reservations/table-status';

export class RestaurantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty({ type: String, nullable: true })
  description!: string | null;

  @ApiProperty()
  address!: string;

  @ApiProperty()
  city!: string;

  @ApiProperty({ example: '09:00' })
  openingTime!: string;

  @ApiProperty({ example: '23:00' })
  closingTime!: string;

  @ApiProperty({ type: String, nullable: true, example: '22:00' })
  lastSeatingTime!: string | null;

  @ApiProperty({ example: 120 })
  defaultReservationDurationMinutes!: number;

  @ApiProperty({ type: String, nullable: true })
  imageUrl!: string | null;

  @ApiProperty({ enum: VenueType, enumName: 'VenueType' })
  venueType!: VenueType;

  @ApiProperty({ enum: BookingMode, enumName: 'BookingMode' })
  bookingMode!: BookingMode;
}

export class FloorZoneDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class FloorFixtureDto extends LayoutFixtureDto {
  @ApiProperty({ format: 'uuid' })
  zoneId!: string;
}

export class TableAvailabilityDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  zoneId!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  capacity!: number;

  @ApiProperty({ enum: TableShape, enumName: 'TableShape' })
  shape!: TableShape;

  @ApiProperty({ description: 'Gornji levi ugao na platnu 800x500' })
  x!: number;

  @ApiProperty()
  y!: number;

  @ApiProperty()
  width!: number;

  @ApiProperty()
  height!: number;

  @ApiProperty({ description: 'Stepeni, oko centra stola' })
  rotation!: number;

  @ApiProperty({ enum: TableStatus, enumName: 'TableStatus' })
  status!: TableStatus;

  @ApiProperty({ type: Date, nullable: true })
  occupiedUntil!: Date | null;

  @ApiProperty({ type: Date, nullable: true, description: 'Samo za HELD' })
  expiresAt!: Date | null;
}

export class RestaurantAvailabilityDto {
  @ApiProperty({ type: RestaurantDto })
  restaurant!: RestaurantDto;

  @ApiProperty({
    description:
      'Lokal koristi svoju kasu, a ona se ne javlja: zauzeće možda kasni',
  })
  posDelayed!: boolean;

  @ApiProperty()
  startTime!: Date;

  @ApiProperty()
  endTime!: Date;

  @ApiProperty({ type: [FloorZoneDto] })
  zones!: FloorZoneDto[];

  @ApiProperty({ type: [TableAvailabilityDto] })
  tables!: TableAvailabilityDto[];

  @ApiProperty({ type: [FloorFixtureDto] })
  fixtures!: FloorFixtureDto[];
}
