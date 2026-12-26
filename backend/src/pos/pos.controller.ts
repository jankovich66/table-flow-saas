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
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { CurrentStaff, StaffGuard } from '../auth/staff.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  AddOrderItemDto,
  CloseOrderDto,
  OpenOrderDto,
  OrderDto,
  PosStateDto,
  TransferOrderDto,
  UpdateOrderItemDto,
} from './dto/pos.dto';
import { OrderItemsService } from './order-items.service';
import { PosTablesService } from './pos-tables.service';
import { PosService } from './pos.service';

@ApiTags('pos')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiNotFoundResponse({ description: 'Ne postoji u ovom lokalu' })
@UseGuards(StaffGuard)
@Controller('pos')
export class PosController {
  constructor(
    private readonly pos: PosService,
    private readonly tables: PosTablesService,
    private readonly items: OrderItemsService,
    private readonly gateway: RealtimeGateway,
  ) {}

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
    @Body() { tableId }: TransferOrderDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<OrderDto> {
    return this.changed(
      staff,
      this.tables.transfer(staff.restaurant.id, orderId, tableId),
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
  private async changed(
    { restaurant }: StaffUserDto,
    action: Promise<OrderDto>,
  ): Promise<OrderDto> {
    const order = await action;
    this.gateway.emitPosOrderUpdated({ restaurantId: restaurant.id });
    return order;
  }
}
