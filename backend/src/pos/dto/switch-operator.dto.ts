import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { PIN_FORMAT } from '../../auth/pin-hash';

export class SwitchOperatorDto {
  @ApiProperty({ example: '4821' })
  @Matches(PIN_FORMAT, { message: 'PIN mora imati tačno 4 cifre' })
  pin!: string;
}
