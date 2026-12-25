import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, LoginResponseDto, StaffUserDto } from './dto/auth.dto';
import { CurrentStaff, StaffGuard } from './staff.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @ApiOperation({ summary: 'Prijava za osoblje restorana' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiUnauthorizedResponse({ description: 'Pogrešan email ili lozinka' })
  @ApiForbiddenResponse({ description: 'Nalog nije povezan sa restoranom' })
  @ApiTooManyRequestsResponse({ description: 'Previše pokušaja' })
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.auth.login(dto);
  }

  @Get('me')
  @UseGuards(StaffGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Prijavljeni radnik i njegov restoran' })
  @ApiOkResponse({ type: StaffUserDto })
  @ApiUnauthorizedResponse({ description: 'Potrebna je prijava' })
  me(@CurrentStaff() staff: StaffUserDto): StaffUserDto {
    return staff;
  }
}
