import { ApiProperty } from '@nestjs/swagger';
import { ReservationStatus } from '../../generated/prisma/enums';

export class ReservationDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  restaurantId!: string;

  @ApiProperty({ format: 'uuid' })
  tableId!: string;

  @ApiProperty()
  startTime!: Date;

  @ApiProperty()
  endTime!: Date;

  @ApiProperty()
  guestCount!: number;

  @ApiProperty({ type: String, nullable: true })
  guestName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  guestPhone!: string | null;

  @ApiProperty({ enum: ReservationStatus, enumName: 'ReservationStatus' })
  status!: ReservationStatus;

  @ApiProperty({ type: Date, nullable: true })
  expiresAt!: Date | null;
}

export class ConfirmedReservationDto extends ReservationDto {
  @ApiProperty({
    description: 'Tajni deo linka za gosta; server ga vraća samo ovde',
  })
  manageToken!: string;

  @ApiProperty({ example: '4958', description: 'Gost ga kaže konobaru' })
  code!: string;

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Do kada se sto čuva gostu koji kasni',
  })
  arrivalDeadline!: Date | null;
}
