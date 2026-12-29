import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { CurrentStaff, StaffGuard } from '../auth/staff.guard';
import {
  ConfirmReservationDto,
  HoldReservationDto,
  WalkInReservationDto,
} from './dto/create-reservation.dto';
import { ExtendReservationDto } from './dto/extend-reservation.dto';
import { ReassignTableDto } from './dto/reassign-table.dto';
import { ReservationCodeDto } from './dto/reservation-code.dto';
import { ConfirmedReservationDto, ReservationDto } from './dto/reservation.dto';
import {
  ListReservationsQueryDto,
  StaffReservationDto,
} from './dto/staff-reservation.dto';
import { UpdateReservationStatusDto } from './dto/update-reservation-status.dto';
import { ReservationsService } from './reservations.service';

@ApiTags('reservations')
@Controller('reservations')
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Post('hold')
  @ApiOperation({ summary: 'Privremeno zaključava sto na 5 minuta' })
  @ApiCreatedResponse({ type: ReservationDto })
  @ApiBadRequestResponse({ description: 'Neispravni podaci ili kapacitet' })
  @ApiNotFoundResponse({ description: 'Sto ne postoji u restoranu' })
  @ApiConflictResponse({ description: 'Sto je zauzet u tom terminu' })
  hold(@Body() dto: HoldReservationDto): Promise<ReservationDto> {
    return this.reservations.hold(dto);
  }

  @Get()
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Rezervacije restorana za jedan dan (osoblje)' })
  @ApiOkResponse({ type: [StaffReservationDto] })
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  list(
    @Query() query: ListReservationsQueryDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<StaffReservationDto[]> {
    return this.reservations.listForDay(staff.restaurant.id, query.date);
  }

  @Post('walk-in')
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiForbiddenResponse({ description: 'Sto pripada drugom restoranu' })
  @ApiOperation({ summary: 'Upisuje gosta bez rezervacije od ovog trenutka' })
  @ApiCreatedResponse({ type: ReservationDto })
  @ApiBadRequestResponse({ description: 'Neispravni podaci ili kapacitet' })
  @ApiNotFoundResponse({ description: 'Sto ne postoji u restoranu' })
  @ApiConflictResponse({ description: 'Sto je zauzet u tom terminu' })
  walkIn(
    @Body() dto: WalkInReservationDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<ReservationDto> {
    return this.reservations.walkIn(dto, staff.restaurant.id);
  }

  @Post('find-by-code')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiOperation({ summary: 'Rezervacija po kodu koji je gost rekao' })
  @ApiOkResponse({ type: StaffReservationDto })
  @ApiNotFoundResponse({ description: 'Lokal nema rezervaciju sa tim kodom' })
  findByCode(
    @Body() { code }: ReservationCodeDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<StaffReservationDto> {
    return this.reservations.findByCode(staff.restaurant.id, code);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Potvrđuje zaključan sto podacima gosta' })
  @ApiOkResponse({ type: ConfirmedReservationDto })
  @ApiBadRequestResponse({ description: 'Neispravni podaci ili kapacitet' })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Rezervacija nije u statusu HELD' })
  @ApiGoneResponse({ description: 'Vreme za potvrdu je isteklo' })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmReservationDto,
  ): Promise<ConfirmedReservationDto> {
    return this.reservations.confirm(id, dto);
  }

  @Post(':id/release')
  @HttpCode(200)
  @ApiOperation({ summary: 'Gost odustaje od zaključanog stola (samo HELD)' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Rezervacija nije u statusu HELD' })
  release(@Param('id', ParseUUIDPipe) id: string): Promise<ReservationDto> {
    return this.reservations.release(id);
  }

  @Post(':id/extend')
  @HttpCode(200)
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiForbiddenResponse({ description: 'Rezervacija je iz drugog restorana' })
  @ApiOperation({ summary: 'Produžava boravak gosta koji sedi za stolom' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Sledi druga rezervacija' })
  extend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendReservationDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<ReservationDto> {
    return this.reservations.extend(id, dto.minutes, staff.restaurant.id);
  }

  @Patch(':id/reassign-table')
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiForbiddenResponse({ description: 'Rezervacija je iz drugog restorana' })
  @ApiOperation({ summary: 'Seli potvrđenu rezervaciju na drugi sto' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiNotFoundResponse({ description: 'Rezervacija ili sto ne postoji' })
  @ApiConflictResponse({
    description: 'Sto je zauzet u tom terminu ili je premali',
  })
  reassignTable(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { tableId }: ReassignTableDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<ReservationDto> {
    return this.reservations.reassignTable(id, tableId, staff.restaurant.id);
  }

  @Patch(':id/status')
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiForbiddenResponse({ description: 'Rezervacija je iz drugog restorana' })
  @ApiOperation({ summary: 'Dolazak, nedolazak, završetak ili otkazivanje' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Promena statusa nije dozvoljena' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReservationStatusDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<ReservationDto> {
    return this.reservations.updateStatus(id, dto.status, staff.restaurant.id);
  }
}
