import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { AdminGuard, CurrentStaff } from '../auth/staff.guard';
import {
  CreateZoneDto,
  LayoutZoneDto,
  SaveLayoutDto,
} from './dto/floor-layout.dto';
import { FloorLayoutService } from './floor-layout.service';

@ApiTags('floor-layout')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@Controller('restaurants/my')
export class FloorLayoutController {
  constructor(private readonly layouts: FloorLayoutService) {}

  @Get('layout')
  @ApiOperation({ summary: 'Zone i stolovi za uređivanje' })
  @ApiOkResponse({ type: [LayoutZoneDto] })
  getLayout(@CurrentStaff() staff: StaffUserDto): Promise<LayoutZoneDto[]> {
    return this.layouts.getLayout(staff.restaurant.id);
  }

  @Post('zones')
  @ApiOperation({ summary: 'Nova zona' })
  @ApiCreatedResponse({ type: LayoutZoneDto })
  @ApiConflictResponse({ description: 'Zona sa tim imenom već postoji' })
  createZone(
    @Body() dto: CreateZoneDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<LayoutZoneDto> {
    return this.layouts.createZone(staff.restaurant.id, dto.name);
  }

  @Delete('zones/:zoneId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Briše praznu zonu' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Zona ne postoji' })
  @ApiConflictResponse({ description: 'Zona ima stolove' })
  deleteZone(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<void> {
    return this.layouts.deleteZone(staff.restaurant.id, zoneId);
  }

  @Put('zones/:zoneId/layout')
  @ApiOperation({ summary: 'Čuva kompletan raspored zone, sve ili ništa' })
  @ApiOkResponse({ type: LayoutZoneDto })
  @ApiBadRequestResponse({ description: 'Preklapanje ili van platna' })
  @ApiNotFoundResponse({ description: 'Zona ne postoji' })
  @ApiConflictResponse({
    description: 'Zastarela verzija, zauzet broj ili sto sa rezervacijom',
  })
  saveLayout(
    @Param('zoneId', ParseUUIDPipe) zoneId: string,
    @Body() dto: SaveLayoutDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<LayoutZoneDto> {
    return this.layouts.saveLayout(staff.restaurant.id, zoneId, dto);
  }
}
