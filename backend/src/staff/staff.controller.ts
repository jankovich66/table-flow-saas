import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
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
import { NewAccountDto } from '../auth/dto/new-account.dto';
import { AdminGuard, CurrentStaff } from '../auth/staff.guard';
import {
  SetPinDto,
  StaffMemberDto,
  UpdateStaffMemberDto,
} from './dto/staff-member.dto';
import { StaffService } from './staff.service';

@ApiTags('staff')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
@ApiForbiddenResponse({ description: 'Potrebna je uloga ADMIN' })
@UseGuards(AdminGuard)
@Controller('restaurants/my/staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @ApiOperation({ summary: 'Tim restorana' })
  @ApiOkResponse({ type: [StaffMemberDto] })
  list(@CurrentStaff() admin: StaffUserDto): Promise<StaffMemberDto[]> {
    return this.staff.list(admin.restaurant.id);
  }

  @Post()
  @ApiOperation({ summary: 'Dodaje konobara' })
  @ApiCreatedResponse({ type: StaffMemberDto })
  @ApiConflictResponse({ description: 'Email je zauzet' })
  create(
    @Body() dto: NewAccountDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<StaffMemberDto> {
    return this.staff.create(admin.restaurant.id, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Ukida ili vraća pristup konobaru' })
  @ApiOkResponse({ type: StaffMemberDto })
  @ApiNotFoundResponse({ description: 'Radnik ne postoji' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffMemberDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<StaffMemberDto> {
    return this.staff.setActive(admin.restaurant.id, id, dto.active);
  }

  @Patch(':id/pin')
  @ApiOperation({ summary: 'Postavlja, menja ili uklanja PIN za kasu' })
  @ApiOkResponse({ type: StaffMemberDto })
  @ApiConflictResponse({ description: 'PIN već koristi drugi radnik' })
  @ApiNotFoundResponse({ description: 'Radnik ne postoji ili je deaktiviran' })
  setPin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { pin }: SetPinDto,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<StaffMemberDto> {
    return this.staff.setPin(admin.restaurant.id, admin.id, id, pin);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Trajno briše nalog konobara' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'Radnik ima račune' })
  @ApiNotFoundResponse({ description: 'Radnik ne postoji' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() admin: StaffUserDto,
  ): Promise<void> {
    return this.staff.remove(admin.restaurant.id, id);
  }
}
