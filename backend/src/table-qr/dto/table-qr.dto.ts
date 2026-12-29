import { ApiProperty } from '@nestjs/swagger';

/** Ono što vidi gost koji je skenirao nalepnicu; bez podataka o rezervacijama. */
export class ScannedTableDto {
  @ApiProperty()
  restaurantName!: string;

  @ApiProperty()
  restaurantSlug!: string;

  @ApiProperty()
  zoneName!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty({ description: 'Lokal prima potvrdu dolaska preko QR koda' })
  enabled!: boolean;
}

export class TableCheckInDto {
  @ApiProperty()
  restaurantName!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  startTime!: Date;

  @ApiProperty()
  endTime!: Date;

  @ApiProperty()
  guestCount!: number;
}

export class TableQrDto {
  @ApiProperty({ format: 'uuid' })
  tableId!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  zoneName!: string;

  @ApiProperty({ description: 'Tajni deo adrese na nalepnici' })
  qrToken!: string;
}
