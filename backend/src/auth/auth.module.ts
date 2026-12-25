import 'dotenv/config';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { AuthService, SESSION_HOURS } from './auth.service';
import { RegistrationService } from './registration.service';
import { AdminGuard, StaffGuard } from './staff.guard';

const MIN_SECRET_LENGTH = 32;

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET mora imati najmanje ${MIN_SECRET_LENGTH} znaka (vidi .env.example)`,
    );
  }
  return secret;
}

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: `${SESSION_HOURS}h`, algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
    // Važi samo gde je postavljen ThrottlerGuard: prijava i registracija.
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
