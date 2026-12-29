import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';
import { CheckInMethod } from '../../generated/prisma/enums';
import { ReservationDto } from './reservation.dto';

export class ListReservationsQueryDto {
  @ApiProperty({
    example: '2027-01-15',
    description: 'Dan po vremenu restorana',
  })
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: '$property mora biti u obliku YYYY-MM-DD',
  })
  date!: string;
}

export class StaffReservationDto extends ReservationDto {
  @ApiProperty()
  tableNumber!: number;

  @ApiProperty({ type: Date, nullable: true })
  checkedInAt!: Date | null;

  @ApiProperty({
    enum: CheckInMethod,
    enumName: 'CheckInMethod',
    nullable: true,
    description: 'QR: gost je sam potvrdio dolazak za stolom',
  })
  checkInMethod!: CheckInMethod | null;
}
