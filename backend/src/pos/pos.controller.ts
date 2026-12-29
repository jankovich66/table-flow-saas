import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { LoginResponseDto, StaffUserDto } from '../auth/dto/auth.dto';
import { CurrentStaff, StaffGuard } from '../auth/staff.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  AddOrderItemDto,
  CloseOrderDto,
  OpenOrderDto,
  OrderDto,
  PosStateDto,
  SplitPayDto,
  SplitPayResultDto,
  TransferOrderDto,
  UpdateOrderItemDto,
} from './dto/pos.dto';
import { SwitchOperatorDto } from './dto/switch-operator.dto';
import { BuiltInPosGuard } from './built-in-pos.guard';
import { OperatorService } from './operator.service';
import { OrderItemsService } from './order-items.service';
import { PosTablesService } from './pos-tables.service';
import { PosService } from './pos.service';

@ApiTags('pos')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiNotFoundResponse({ description: 'Ne postoji u ovom lokalu' })
@UseGuards(StaffGuard, BuiltInPosGuard)
@Controller('pos')
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly tables: PosTablesService,
    private readonly items: OrderItemsService,
    private readonly operators: OperatorService,
    private readonly gateway: RealtimeGateway,
  ) {}

  @Post('operator')
  @HttpCode(200)
  @ApiOperation({ summary: 'PIN-om prebacuje kasu na drugog radnika' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiForbiddenResponse({ description: 'Pogrešan PIN' })
  @ApiTooManyRequestsResponse({ description: 'Previše pogrešnih PIN-ova' })
  switchOperator(
    @Body() { pin }: SwitchOperatorDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<LoginResponseDto> {
    return this.operators.switchTo(staff.restaurant.id, pin);
  }

  @Get('state')
  @ApiOperation({ summary: 'Sala, otvoreni računi i cenovnik lokala' })
  @ApiOkResponse({ type: PosStateDto })
  state(@CurrentStaff() staff: StaffUserDto): Promise<PosStateDto> {
    return this.pos.getState(staff.restaurant);
  }

  @Post('tables/:tableId/open-order')
  @ApiOperation({ summary: 'Otvara račun i po potrebi zauzima sto' })
  @ApiCreatedResponse({ type: OrderDto })
  @ApiConflictResponse({
    description: 'Sto ima račun, rezervisan je ili lokal ne radi',
  })
  open(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @Body() dto: OpenOrderDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.tables.open(staff.restaurant.id, staff.id, tableId, dto),
    );
  }

  @Post('orders/:orderId/items')
  @ApiOperation({ summary: 'Dodaje artikal na račun' })
  @ApiCreatedResponse({ type: OrderDto })
  @ApiConflictResponse({ description: 'Nema na stanju ili je račun zatvoren' })
  addItem(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: AddOrderItemDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.items.add(staff.restaurant.id, orderId, dto),
    );
  }

  @Patch('orders/:orderId/items/:itemId')
  @ApiOperation({ summary: 'Menja količinu ili napomenu stavke' })
  @ApiOkResponse({ type: OrderDto })
  @ApiConflictResponse({ description: 'Nema na stanju ili je račun zatvoren' })
  updateItem(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() dto: UpdateOrderItemDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.items.update(staff.restaurant.id, orderId, itemId, dto),
    );
  }

  @Delete('orders/:orderId/items/:itemId')
  @ApiOperation({ summary: 'Briše stavku i vraća zalihe' })
  @ApiOkResponse({ type: OrderDto })
  @ApiConflictResponse({ description: 'Račun je zatvoren' })
  removeItem(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.items.remove(staff.restaurant.id, orderId, itemId),
    );
  }

  @Post('orders/:orderId/transfer')
  @HttpCode(200)
  @ApiOperation({ summary: 'Prebacuje račun i gosta na slobodan sto' })
  @ApiOkResponse({ type: OrderDto })
  @ApiConflictResponse({ description: 'Sto nije slobodan ili je premali' })
  transfer(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: TransferOrderDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.tables.transfer(staff.restaurant.id, orderId, dto),
    );
  }

  @Post('orders/:orderId/close')
  @HttpCode(200)
  @ApiOperation({ summary: 'Naplaćuje račun i oslobađa sto' })
  @ApiOkResponse({ type: OrderDto })
  @ApiConflictResponse({
    description: 'Račun je prazan, promenjen ili već zatvoren',
  })
  close(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CloseOrderDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.pos.close(staff.restaurant.id, staff.id, orderId, dto),
    );
  }

  @Post('orders/:orderId/split-pay')
  @HttpCode(200)
  @ApiOperation({ summary: 'Naplaćuje deo računa, a ostatak ostaje otvoren' })
  @ApiOkResponse({ type: SplitPayResultDto })
  @ApiConflictResponse({ description: 'Račun je promenjen ili već zatvoren' })
  splitPay(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: SplitPayDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<SplitPayResultDto> {
    return this.changed(
      staff,
      this.pos.splitPay(staff.restaurant.id, staff.id, orderId, dto),
    );
  }

  @Post('orders/:orderId/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'Poništava račun i vraća zalihe' })
  @ApiOkResponse({ type: OrderDto })
  @ApiForbiddenResponse({
    description: 'Račun sa stavkama poništava samo ADMIN',
  })
  cancel(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.pos.cancel(staff.restaurant.id, staff, orderId),
    );
  }

  /** Tek posle upisa javlja svim kasama lokala da učitaju novo stanje. */
  private async changed<T>(
    { restaurant }: StaffUserDto,
    action: Promise<T>,
  ): Promise<T> {
    const result = await action;
    this.gateway.emitPosOrderUpdated({ restaurantId: restaurant.id });
    return result;
  }
}
