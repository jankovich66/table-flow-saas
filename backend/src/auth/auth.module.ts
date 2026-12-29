import 'dotenv/config';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { AuthService, SESSION_HOURS } from './auth.service';
import { jwtSecret } from './jwt-secret';
import { RegistrationService } from './registration.service';
import { AdminGuard, StaffGuard } from './staff.guard';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: `${SESSION_HOURS}h`, algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    // Važi samo gde je postavljen ThrottlerGuard: prijava, registracija, link za gosta, QR na stolu i spoljna kasa.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 10 }],
      errorMessage: 'Previše pokušaja. Sačekaj malo i pokušaj ponovo.',
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, RegistrationService, StaffGuard, AdminGuard],
  exports: [AuthService, StaffGuard, AdminGuard],
})
export class AuthModule {}
