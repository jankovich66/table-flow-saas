import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { AdminGuard, CurrentStaff } from '../auth/staff.guard';
import {
  UpdateVenueSettingsDto,
  VenueSettingsDto,
} from './dto/venue-settings.dto';
import { VenueSettingsService } from './venue-settings.service';

@ApiTags('restaurants')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@Controller('restaurants/my')
export class VenueSettingsController {
  constructor(private readonly settings: VenueSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Podešavanja lokala prijavljenog administratora' })
  @ApiOkResponse({ type: VenueSettingsDto })
  get(@CurrentStaff() admin: StaffUserDto): Promise<VenueSettingsDto> {
    return this.settings.get(admin.restaurant.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Menja poslata podešavanja lokala' })
  @ApiOkResponse({ type: VenueSettingsDto })
  @ApiBadRequestResponse({ description: 'Neispravna podešavanja' })
  update(
    @Body() dto: UpdateVenueSettingsDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<VenueSettingsDto> {
    return this.settings.update(admin.restaurant.id, dto);
  }
}
