import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ReassignTableDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Sto istog lokala, slobodan u terminu rezervacije',
  })
  @IsUUID()
  tableId!: string;
}
