import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, Matches } from 'class-validator';
import { IfSent } from '../../common/if-sent.decorator';

const DATE_MESSAGE = 'Datum mora postojati i biti u obliku YYYY-MM-DD';

const BusinessDate = (description: string) =>
  applyDecorators(
    ApiPropertyOptional({ example: '2027-01-15', description }),
    IfSent(),
    IsISO8601({ strict: true }, { message: DATE_MESSAGE }),
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: DATE_MESSAGE }),
  );

export class ReportQueryDto {
  @BusinessDate('Prvi radni dan; bez vrednosti današnji')
  from?: string;

  @BusinessDate('Poslednji radni dan, uključivo; bez vrednosti današnji')
  to?: string;
}

export class PaymentTotalsDto {
  @ApiProperty()
  CASH!: number;

  @ApiProperty()
  CARD!: number;

  @ApiProperty()
  OTHER!: number;
}

export class SalesTotalsDto {
  @ApiProperty({ description: 'Naplaćeno, sa uračunatim popustom' })
  revenueRsd!: number;

  @ApiProperty()
  paidOrders!: number;

  @ApiProperty({ description: 'Zaokruženo na ceo dinar' })
  averageRsd!: number;

  @ApiProperty()
  discountRsd!: number;
}

export class StaffSalesDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'Računi koje je naplatio' })
  revenueRsd!: number;

  @ApiProperty()
  paidOrders!: number;

  @ApiProperty({ type: PaymentTotalsDto })
  payments!: PaymentTotalsDto;

  @ApiProperty({ description: 'Računi otvoreni u periodu, bez poništenih' })
  openedOrders!: number;
}

export class ItemSalesDto {
  @ApiProperty({ format: 'uuid' })
  menuItemId!: string;

  @ApiProperty({ description: 'Naziv sa poslednjeg računa u periodu' })
  name!: string;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({ description: 'Pre popusta, koji se daje na ceo račun' })
  revenueRsd!: number;
}

export class ReservationCountsDto {
  @ApiProperty({ description: 'Potvrđene, gost još nije stigao' })
  confirmed!: number;

  @ApiProperty({ description: 'Gost je došao, i ako je u međuvremenu otišao' })
  seated!: number;

  @ApiProperty({ description: 'Gosti bez rezervacije' })
  walkIn!: number;

  @ApiProperty()
  noShow!: number;

  @ApiProperty({ description: 'Bez zaključavanja koja nisu ni potvrđena' })
  cancelled!: number;
}

export class OpenOrdersDto {
  @ApiProperty()
  count!: number;

  @ApiProperty()
  totalRsd!: number;
}

export class ReportDto {
  @ApiProperty({ example: '2027-01-15' })
  from!: string;

  @ApiProperty({ example: '2027-01-15' })
  to!: string;

  @ApiProperty({
    example: '09:00',
    description: 'Kada počinje radni dan, po vremenu lokala',
  })
  dayStartsAt!: string;

  @ApiProperty({ type: SalesTotalsDto })
  totals!: SalesTotalsDto;

  @ApiProperty({ type: PaymentTotalsDto })
  payments!: PaymentTotalsDto;

  @ApiProperty({ type: [StaffSalesDto] })
  staff!: StaffSalesDto[];

  @ApiProperty({ type: [ItemSalesDto], description: 'Najviše 10' })
  topItems!: ItemSalesDto[];

  @ApiProperty({ type: ReservationCountsDto })
  reservations!: ReservationCountsDto;

  @ApiProperty({
    type: OpenOrdersDto,
    description: 'Nenaplaćeno u ovom trenutku; ne ulazi u promet',
  })
  openOrders!: OpenOrdersDto;
}
