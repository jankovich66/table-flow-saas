import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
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
import { MenuUpdatedInterceptor } from './menu-updated.interceptor';
import {
  MenuCategoryDto,
  MenuCategoryOrderDto,
  MenuItemDto,
  NewMenuCategoryDto,
  NewMenuItemDto,
  UpdateMenuCategoryDto,
  UpdateMenuItemDto,
} from './dto/menu.dto';
import { MenuService } from './menu.service';

@ApiTags('menu')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@UseInterceptors(MenuUpdatedInterceptor)
@Controller('menu/my')
export class MenuAdminController {
  constructor(private readonly menu: MenuService) {}

  @Post('categories')
  @ApiOperation({ summary: 'Dodaje kategoriju na kraj cenovnika' })
  @ApiCreatedResponse({ type: MenuCategoryDto })
  @ApiConflictResponse({ description: 'Naziv je zauzet' })
  createCategory(
    @Body() dto: NewMenuCategoryDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<MenuCategoryDto> {
    return this.menu.createCategory(admin.restaurant.id, dto);
  }

  @Put('categories/order')
  @HttpCode(204)
  @ApiOperation({ summary: 'Menja redosled svih kategorija' })
  @ApiNoContentResponse()
  @ApiConflictResponse({
    description: 'Lista kategorija je u međuvremenu promenjena',
  })
  reorderCategories(
    @Body() dto: MenuCategoryOrderDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<void> {
    return this.menu.reorderCategories(admin.restaurant.id, dto.ids);
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Menja naziv kategorije' })
  @ApiOkResponse({ type: MenuCategoryDto })
  @ApiNotFoundResponse({ description: 'Kategorija ne postoji' })
  @ApiConflictResponse({ description: 'Naziv je zauzet' })
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuCategoryDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<MenuCategoryDto> {
    return this.menu.updateCategory(admin.restaurant.id, id, dto);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Arhivira praznu kategoriju' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Kategorija ne postoji' })
  @ApiConflictResponse({ description: 'Kategorija ima artikle' })
  archiveCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<void> {
    return this.menu.archiveCategory(admin.restaurant.id, id);
  }

  @Post('items')
  @ApiOperation({ summary: 'Dodaje artikal' })
  @ApiCreatedResponse({ type: MenuItemDto })
  @ApiNotFoundResponse({ description: 'Kategorija ne postoji' })
  @ApiConflictResponse({ description: 'Šifra je zauzeta' })
  createItem(
    @Body() dto: NewMenuItemDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<MenuItemDto> {
    return this.menu.createItem(admin.restaurant.id, dto);
  }

  @Patch('items/:id')
  @ApiOperation({ summary: 'Menja poslata polja artikla' })
  @ApiOkResponse({ type: MenuItemDto })
  @ApiNotFoundResponse({ description: 'Artikal ili kategorija ne postoji' })
  @ApiConflictResponse({ description: 'Šifra je zauzeta' })
  updateItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMenuItemDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<MenuItemDto> {
    return this.menu.updateItem(admin.restaurant.id, id, dto);
  }

  @Delete('items/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Arhivira artikal' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Artikal ne postoji' })
  archiveItem(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<void> {
    return this.menu.archiveItem(admin.restaurant.id, id);
  }
}
