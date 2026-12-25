import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ReservationStatus } from '../../generated/prisma/enums';

const TARGET_STATUSES = [
  ReservationStatus.SEATED,
  ReservationStatus.NO_SHOW,
  ReservationStatus.COMPLETED,
  ReservationStatus.CANCELLED,
] as const;

export type TargetStatus = (typeof TARGET_STATUSES)[number];

export class UpdateReservationStatusDto {
  @ApiProperty({ enum: TARGET_STATUSES })
  @IsIn(TARGET_STATUSES)
  status!: TargetStatus;
}
