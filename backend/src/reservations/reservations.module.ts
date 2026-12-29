import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { GuestReservationsController } from './guest-reservations.controller';
import { GuestReservationsService } from './guest-reservations.service';
import { NoShowService } from './no-show.service';
import { ReservationExpiryService } from './reservation-expiry.service';
import { ReservationsController } from './reservations.controller';
import { ReservationsService } from './reservations.service';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [ReservationsController, GuestReservationsController],
  providers: [
    GuestReservationsService,
    NoShowService,
    ReservationsService,
    ReservationExpiryService,
  ],
  exports: [ReservationExpiryService, ReservationsService],
})
export class ReservationsModule {}
