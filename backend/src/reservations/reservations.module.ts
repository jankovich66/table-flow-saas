import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ReservationExpiryService } from './reservation-expiry.service';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [ReservationsController],
  providers: [ReservationsService, ReservationExpiryService],
  exports: [ReservationExpiryService],
})
export class ReservationsModule {}
