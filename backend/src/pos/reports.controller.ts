import { Controller, Get, Query, UseGuards } from '@nestjs/common';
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
import { ReportDto, ReportQueryDto } from './dto/report.dto';
import { ReportsService } from './reports.service';

@ApiTags('pos')
@ApiBearerAuth()
@UseGuards(AdminGuard)
@Controller('pos/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Pazar i rezervacije za period (ADMIN)' })
  @ApiOkResponse({ type: ReportDto })
  @ApiBadRequestResponse({ description: 'Neispravan ili predug period' })
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  @ApiForbiddenResponse({ description: 'Samo za administratora' })
  get(
    @Query() query: ReportQueryDto,
    @CurrentStaff() staff: StaffUserDto,
  ): Promise<ReportDto> {
    return this.reports.get(staff.restaurant.id, query);
  }
}
