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
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto, LoginResponseDto, StaffUserDto } from './dto/auth.dto';
import { RegisterRestaurantDto } from './dto/register-restaurant.dto';
import { RegistrationService } from './registration.service';
import { CurrentStaff, StaffGuard } from './staff.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly registration: RegistrationService,
  ) {}

  @Post('register-restaurant')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  @ApiOperation({ summary: 'Otvara nov restoran i prijavljuje vlasnika' })
  @ApiCreatedResponse({ type: LoginResponseDto })
  @ApiConflictResponse({ description: 'Email je zauzet' })
  @ApiTooManyRequestsResponse({ description: 'Previše pokušaja' })
  registerRestaurant(
    @Body() dto: RegisterRestaurantDto,
  ): Promise<LoginResponseDto> {
    return this.registration.register(dto);
  }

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
