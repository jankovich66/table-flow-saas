import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

export class ReservationCodeDto {
  @ApiProperty({ example: '4958', description: 'Razmaci se zanemaruju' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s/g, '') : value,
  )
  @Matches(/^\d{4}$/, { message: 'Kod ima četiri cifre' })
  code!: string;
}
