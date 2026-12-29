import {
  Body,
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
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ReservationCodeDto } from '../reservations/dto/reservation-code.dto';
import { ScannedTableDto, TableCheckInDto } from './dto/table-qr.dto';
import { TableQrService } from './table-qr.service';
import { TableThrottlerGuard } from './table-throttler.guard';

const CHECK_IN_WINDOW_MS = 5 * 60_000;

@ApiTags('table-qr')
@ApiNotFoundResponse({ description: 'QR kod ili kod rezervacije ne važi' })
@ApiTooManyRequestsResponse({ description: 'Previše pokušaja' })
@UseGuards(TableThrottlerGuard)
@Controller('table-qr/:token')
export class TableQrController {
  constructor(private readonly tables: TableQrService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Sto čiju je nalepnicu gost skenirao' })
  @ApiOkResponse({ type: ScannedTableDto })
  scan(@Param('token') token: string): Promise<ScannedTableDto> {
    return this.tables.scan(token);
  }

  @Post('check-in')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: CHECK_IN_WINDOW_MS } })
  @ApiOperation({ summary: 'Gost kodom potvrđuje da je za stolom' })
  @ApiOkResponse({ type: TableCheckInDto })
  @ApiForbiddenResponse({ description: 'Lokal nije uključio QR potvrdu' })
  @ApiConflictResponse({ description: 'Drugi sto, prerano ili prekasno' })
  checkIn(
    @Param('token') token: string,
    @Body() { code }: ReservationCodeDto,
  ): Promise<TableCheckInDto> {
    return this.tables.checkIn(token, code);
  }
}
