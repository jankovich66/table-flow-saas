import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

const EXTENSIONS = [30, 60] as const;

export class ExtendReservationDto {
  @ApiProperty({ enum: EXTENSIONS })
  @IsIn(EXTENSIONS)
  minutes!: (typeof EXTENSIONS)[number];
}
