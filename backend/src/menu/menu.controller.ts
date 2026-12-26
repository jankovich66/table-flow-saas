import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { StaffUserDto } from '../auth/dto/auth.dto';
import { CurrentStaff, StaffGuard } from '../auth/staff.guard';
import { MenuCategoryDto } from './dto/menu.dto';
import { MenuService } from './menu.service';

@ApiTags('menu')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@UseGuards(StaffGuard)
@Controller('menu/my')
export class MenuController {
  constructor(private readonly menu: MenuService) {}

  @Get()
  @ApiOperation({ summary: 'Cenovnik lokala prijavljenog korisnika' })
  @ApiOkResponse({ type: [MenuCategoryDto] })
  get(@CurrentStaff() staff: StaffUserDto): Promise<MenuCategoryDto[]> {
    return this.menu.get(staff.restaurant.id);
  }
}
