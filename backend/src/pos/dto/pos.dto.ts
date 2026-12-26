import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { applyDecorators } from '@nestjs/common';
import { IfSent } from '../../common/if-sent.decorator';
import { EmptyAs } from '../../common/transforms';
import { OrderStatus, PaymentMethod } from '../../generated/prisma/enums';
import { MenuCategoryDto } from '../../menu/dto/menu.dto';
import { StaffReservationDto } from '../../reservations/dto/staff-reservation.dto';
import {
  FloorFixtureDto,
  FloorZoneDto,
  TableAvailabilityDto,
} from '../../restaurants/dto/restaurant.dto';

const MAX_QUANTITY = 999;
const QUANTITY_MESSAGE = `Količina mora biti ceo broj od 1 do ${MAX_QUANTITY}`;
const DISCOUNT_MESSAGE = 'Popust mora biti ceo broj od 0 do 100';

const Quantity = () =>
  applyDecorators(
    IfSent(),
    IsInt({ message: QUANTITY_MESSAGE }),
    Min(1, { message: QUANTITY_MESSAGE }),
    Max(MAX_QUANTITY, { message: QUANTITY_MESSAGE }),
  );

const Note = (example: string) =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      nullable: true,
      maxLength: 120,
      example,
    }),
    EmptyAs(null),
    IsOptional(),
    IsString(),
    MaxLength(120, { message: 'Napomena može imati najviše 120 znakova' }),
  );

const AcknowledgedReservation = () =>
  applyDecorators(
    ApiPropertyOptional({
      format: 'uuid',
      description:
        'Rezervacija u naredna 2 sata za koju je konobar potvrdio da zna; bez nje je odgovor 409',
    }),
    IfSent(),
    IsUUID(),
  );

export class OpenOrderDto {
  @ApiPropertyOptional({
    default: 1,
    description: 'Samo kada kasa sama zauzima slobodan sto',
  })
  @IfSent()
  @IsInt()
  @Min(1)
  guestCount?: number;

  @Note('Rođendan')
  note?: string | null;

  @AcknowledgedReservation()
  acknowledgedReservationId?: string;
}

export class AddOrderItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  menuItemId!: string;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: MAX_QUANTITY })
  @Quantity()
  quantity?: number;

  @Note('bez leda')
  note?: string | null;
}

export class UpdateOrderItemDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_QUANTITY })
  @Quantity()
  quantity?: number;

  @Note('bez leda')
  note?: string | null;
}

export class TransferOrderDto {
  @ApiProperty({ format: 'uuid', description: 'Slobodan sto istog lokala' })
  @IsUUID()
  tableId!: string;

  @AcknowledgedReservation()
  acknowledgedReservationId?: string;
}

export class PaymentDto {
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' })
  @IsEnum(PaymentMethod, { message: 'Izaberi način plaćanja' })
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: 0, minimum: 0, maximum: 100 })
  @IfSent()
  @IsInt({ message: DISCOUNT_MESSAGE })
  @Min(0, { message: DISCOUNT_MESSAGE })
  @Max(100, { message: DISCOUNT_MESSAGE })
  discountPercent?: number;
}

export class CloseOrderDto extends PaymentDto {
  @ApiPropertyOptional({
    description:
      'Iznos koji je kasir video; naplata se odbija ako je u međuvremenu promenjen',
  })
  @IfSent()
  @IsInt()
  @Min(0)
  expectedTotalRsd?: number;
}

export class SplitItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  orderItemId!: string;

  @ApiProperty({ minimum: 1, maximum: MAX_QUANTITY })
  @IsInt({ message: QUANTITY_MESSAGE })
  @Min(1, { message: QUANTITY_MESSAGE })
  @Max(MAX_QUANTITY, { message: QUANTITY_MESSAGE })
  quantity!: number;
}

export class SplitPayDto extends PaymentDto {
  @ApiProperty({ type: [SplitItemDto] })
  @IsArray()
  @ArrayNotEmpty({ message: 'Izaberi bar jednu stavku' })
  @ArrayMaxSize(500)
  @ArrayUnique((item: SplitItemDto | null) => item?.orderItemId, {
    message: 'Ista stavka je navedena dva puta',
  })
  @ValidateNested({ each: true })
  @Type(() => SplitItemDto)
  items!: SplitItemDto[];

  @ApiPropertyOptional({
    description:
      'Zbir celog računa koji je kasir video; ponovljen zahtev zato ne naplaćuje dvaput',
  })
  @IfSent()
  @IsInt()
  @Min(0)
  expectedOrderTotalRsd?: number;
}

export class OrderItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  menuItemId!: string;

  @ApiProperty()
  itemNameSnapshot!: string;

  @ApiProperty()
  unitPriceRsd!: number;

  @ApiProperty()
  quantity!: number;

  @ApiProperty({ type: String, nullable: true })
  note!: string | null;

  @ApiProperty()
  createdAt!: Date;
}

export class OrderDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  tableId!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  reservationId!: string | null;

  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status!: OrderStatus;

  @ApiProperty({
    enum: PaymentMethod,
    enumName: 'PaymentMethod',
    nullable: true,
  })
  paymentMethod!: PaymentMethod | null;

  @ApiProperty()
  discountPercent!: number;

  @ApiProperty({
    description: 'Dok je OPEN zbir stavki, a posle naplate konačan iznos',
  })
  totalRsd!: number;

  @ApiProperty({ type: String, nullable: true })
  note!: string | null;

  @ApiProperty()
  openedAt!: Date;

  @ApiProperty({ type: Date, nullable: true })
  closedAt!: Date | null;

  @ApiProperty({ description: 'Ime radnika' })
  openedBy!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Ime radnika' })
  closedBy!: string | null;

  @ApiProperty({ type: [OrderItemDto] })
  items!: OrderItemDto[];
}

export class SplitPayResultDto {
  @ApiProperty({ type: OrderDto, description: 'Naplaćen deo' })
  paid!: OrderDto;

  @ApiProperty({
    type: OrderDto,
    nullable: true,
    description: 'Ostatak na stolu; null kada je sve naplaćeno',
  })
  remaining!: OrderDto | null;
}

export class PosStateDto {
  @ApiProperty({ type: [FloorZoneDto] })
  zones!: FloorZoneDto[];

  @ApiProperty({ type: [FloorFixtureDto] })
  fixtures!: FloorFixtureDto[];

  @ApiProperty({ type: [TableAvailabilityDto] })
  tables!: TableAvailabilityDto[];

  @ApiProperty({
    type: [StaffReservationDto],
    description: 'Zauzeća koja su u toku ili počinju uskoro',
  })
  reservations!: StaffReservationDto[];

  @ApiProperty({
    type: [StaffReservationDto],
    description:
      'Potvrđene rezervacije čiji gost još nije stigao, a počele su ili počinju u naredna 2 sata',
  })
  upcoming!: StaffReservationDto[];

  @ApiProperty({ type: [OrderDto], description: 'Svi otvoreni računi' })
  orders!: OrderDto[];

  @ApiProperty({ type: [MenuCategoryDto] })
  menu!: MenuCategoryDto[];
}
