import { ApiProperty } from '@nestjs/swagger';
import { ReservationStatus } from '../../generated/prisma/enums';

/** Ono što gost vidi preko svog linka; bez telefona i ID-jeva. */
export class ManagedReservationDto {
  @ApiProperty()
  restaurantName!: string;

  @ApiProperty()
  restaurantSlug!: string;

  @ApiProperty()
  address!: string;

  @ApiProperty()
  city!: string;

  @ApiProperty()
  zoneName!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  startTime!: Date;

  @ApiProperty()
  endTime!: Date;

  @ApiProperty()
  guestCount!: number;

  @ApiProperty({ type: String, nullable: true })
  guestName!: string | null;

  @ApiProperty({ enum: ReservationStatus, enumName: 'ReservationStatus' })
  status!: ReservationStatus;

  @ApiProperty({ description: 'Potvrđena je i rok za otkazivanje traje' })
  canCancel!: boolean;

  @ApiProperty({ description: 'Poslednji trenutak za otkazivanje' })
  cancelUntil!: Date;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '4958',
    description: 'Samo dok je rezervacija potvrđena ili u toku',
  })
  code!: string | null;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Do kada se sto čuva gostu koji kasni',
  })
  arrivalDeadline!: Date | null;

  @ApiProperty({
    description: 'Termin je počeo, a prethodni gosti još nisu platili',
  })
  waitingForTable!: boolean;
}
