import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ConfirmReservationDto,
  HoldReservationDto,
  WalkInReservationDto,
} from './dto/create-reservation.dto';
import { ReservationDto } from './dto/reservation.dto';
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

  @Post('walk-in')
  @ApiOperation({ summary: 'Upisuje gosta bez rezervacije od ovog trenutka' })
  @ApiCreatedResponse({ type: ReservationDto })
  @ApiBadRequestResponse({ description: 'Neispravni podaci ili kapacitet' })
  @ApiNotFoundResponse({ description: 'Sto ne postoji u restoranu' })
  @ApiConflictResponse({ description: 'Sto je zauzet u tom terminu' })
  walkIn(@Body() dto: WalkInReservationDto): Promise<ReservationDto> {
    return this.reservations.walkIn(dto);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Potvrđuje zaključan sto podacima gosta' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiBadRequestResponse({ description: 'Neispravni podaci ili kapacitet' })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Rezervacija nije u statusu HELD' })
  @ApiGoneResponse({ description: 'Vreme za potvrdu je isteklo' })
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmReservationDto,
  ): Promise<ReservationDto> {
    return this.reservations.confirm(id, dto);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Završava ili otkazuje rezervaciju' })
  @ApiOkResponse({ type: ReservationDto })
  @ApiNotFoundResponse({ description: 'Rezervacija ne postoji' })
  @ApiConflictResponse({ description: 'Promena statusa nije dozvoljena' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReservationStatusDto,
  ): Promise<ReservationDto> {
    return this.reservations.updateStatus(id, dto.status);
  }
}
