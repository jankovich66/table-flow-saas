import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ManagedReservationDto } from './dto/managed-reservation.dto';
import { GuestReservationsService } from './guest-reservations.service';

@ApiTags('reservations')
@ApiNotFoundResponse({ description: 'Link nije ispravan' })
@ApiTooManyRequestsResponse({ description: 'Previše pokušaja' })
@UseGuards(ThrottlerGuard)
@Controller('reservations/manage/:token')
export class GuestReservationsController {
  constructor(private readonly reservations: GuestReservationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Gost gleda svoju rezervaciju' })
  @ApiOkResponse({ type: ManagedReservationDto })
  get(@Param('token') token: string): Promise<ManagedReservationDto> {
    return this.reservations.get(token);
  }

  @Post('cancel')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Gost otkazuje, najkasnije 60 minuta pre početka' })
  @ApiOkResponse({ type: ManagedReservationDto })
  @ApiConflictResponse({ description: 'Rok je prošao ili nije potvrđena' })
  cancel(@Param('token') token: string): Promise<ManagedReservationDto> {
    return this.reservations.cancel(token);
  }
}
