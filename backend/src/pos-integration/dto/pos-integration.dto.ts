import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { IfSent } from '../../common/if-sent.decorator';
import { IsInstant } from '../../common/is-instant.decorator';
import { TableStatus } from '../../reservations/table-status';

const MAX_INT = 2_147_483_647;

export class OpenTableDto {
  @ApiProperty({ minimum: 1, example: 5 })
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  tableNumber!: number;

  @ApiPropertyOptional({
    format: 'date-time',
    description: 'Kada je račun otvoren, po satu kase; ako ga kasa zna',
  })
  @IfSent()
  @IsInstant()
  openedAt?: string;
}

export class PosSyncDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Nov pri svakom pokretanju programa',
  })
  @IsUUID()
  session!: string;

  @ApiProperty({
    minimum: 1,
    description:
      'Raste sa svakim slanjem; spisak koji stigne preko reda se odbacuje',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  sequence!: number;

  @ApiProperty({ format: 'date-time', description: 'Sat računara u lokalu' })
  @IsInstant()
  sentAt!: string;

  @ApiPropertyOptional({
    type: [OpenTableDto],
    description:
      'SVI stolovi koji su sada otvoreni; izostavljeni su slobodni. Ako kasa trenutno ne zna stanje, polje se ne šalje i ništa se ne menja.',
  })
  @IfSent()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => OpenTableDto)
  openTables?: OpenTableDto[];
}

export class PosTableDto {
  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  zoneName!: string;

  @ApiProperty()
  capacity!: number;

  @ApiProperty({ enum: TableStatus, enumName: 'TableStatus' })
  status!: TableStatus;

  @ApiProperty({
    type: Date,
    nullable: true,
    description:
      'Početak rezervacije čiji gost još nije stigao, najviše 2 sata unapred',
  })
  reservedAt!: Date | null;
}

export class PosSyncResultDto {
  @ApiProperty()
  serverTime!: Date;

  @ApiProperty({
    description: 'false: spisak nije poslat ili je stigao preko reda',
  })
  applied!: boolean;

  @ApiProperty()
  restaurantName!: string;

  @ApiProperty({
    type: [Number],
    description: 'Poslati brojevi stolova kojih nema u Table Flow-u',
  })
  unknownTables!: number[];

  @ApiProperty({ type: [PosTableDto] })
  tables!: PosTableDto[];
}

export class PosKeyDto {
  @ApiProperty({
    example: 'tfk_…',
    description: 'Prikazuje se samo jednom; čuva se samo njegov hash',
  })
  key!: string;
}
