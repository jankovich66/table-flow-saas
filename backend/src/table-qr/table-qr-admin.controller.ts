import {
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { AdminGuard, CurrentStaff } from '../auth/staff.guard';
import { TableQrDto } from './dto/table-qr.dto';
import { TableQrService } from './table-qr.service';

@ApiTags('table-qr')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@Controller('restaurants/my/table-qr')
export class TableQrAdminController {
  constructor(private readonly tables: TableQrService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'QR kodovi svih stolova, za štampu nalepnica' })
  @ApiOkResponse({ type: [TableQrDto] })
  list(@CurrentStaff() admin: StaffUserDto): Promise<TableQrDto[]> {
    return this.tables.list(admin.restaurant.id);
  }

  @Post(':tableId/regenerate')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Pravi nov QR kod; stara nalepnica prestaje da važi',
  })
  @ApiOkResponse({ type: TableQrDto })
  @ApiNotFoundResponse({ description: 'Sto ne postoji u ovom lokalu' })
  regenerate(
    @Param('tableId', ParseUUIDPipe) tableId: string,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<TableQrDto> {
    return this.tables.regenerate(admin.restaurant.id, tableId);
  }
}
