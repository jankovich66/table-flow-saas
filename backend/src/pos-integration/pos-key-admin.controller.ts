import {
  Controller,
  Delete,
  Header,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { AdminGuard, CurrentStaff } from '../auth/staff.guard';
import { PosKeyDto } from './dto/pos-integration.dto';
import { PosIntegrationService } from './pos-integration.service';

@ApiTags('pos-integration')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@Controller('restaurants/my/external-pos-key')
export class PosKeyAdminController {
  constructor(private readonly integration: PosIntegrationService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Pravi nov ključ kase; stari odmah prestaje' })
  @ApiCreatedResponse({ type: PosKeyDto })
  create(@CurrentStaff() { restaurant }: StaffUserDto): Promise<PosKeyDto> {
    return this.integration.createKey(restaurant.id);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Poništava ključ i oslobađa stolove kase' })
  @ApiNoContentResponse()
  revoke(@CurrentStaff() { restaurant }: StaffUserDto): Promise<void> {
    return this.integration.revokeKey(restaurant.id);
  }
}
