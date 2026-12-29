import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { PosSyncDto, PosSyncResultDto } from './dto/pos-integration.dto';
import { PosIntegrationService } from './pos-integration.service';
import {
  PosKeyGuard,
  PosKeyThrottlerGuard,
  PosRestaurantId,
} from './pos-key.guard';

@ApiTags('pos-integration')
@ApiBearerAuth()
@UseGuards(PosKeyGuard, PosKeyThrottlerGuard)
@Controller('pos-integration')
export class PosIntegrationController {
  constructor(private readonly integration: PosIntegrationService) {}

  @Post('sync')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Postojeća kasa javlja koji su stolovi otvoreni',
    description:
      'Prijava je ključ lokala: Authorization: Bearer tfk_… Artikli i iznosi se ne šalju; nepoznato polje je greška.',
  })
  @ApiOkResponse({ type: PosSyncResultDto })
  @ApiBadRequestResponse({ description: 'Neispravan spisak' })
  @ApiUnauthorizedResponse({ description: 'Ključ ne važi' })
  @ApiConflictResponse({ description: 'Lokal koristi ugrađenu kasu' })
  @ApiTooManyRequestsResponse({ description: 'Više od 60 poziva u minutu' })
  sync(
    @PosRestaurantId() restaurantId: string,
    @Body() dto: PosSyncDto,
  ): Promise<PosSyncResultDto> {
    return this.integration.sync(restaurantId, dto);
  }
}
