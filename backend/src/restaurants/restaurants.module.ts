import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { RestaurantsController } from './restaurants.controller';
import { RestaurantsService } from './restaurants.service';
import { VenueSettingsController } from './venue-settings.controller';
import { VenueSettingsService } from './venue-settings.service';

@Module({
  imports: [AuthModule, RealtimeModule, ReservationsModule],
  controllers: [RestaurantsController, VenueSettingsController],
  providers: [RestaurantsService, VenueSettingsService],
  exports: [RestaurantsService],
})
export class RestaurantsModule {}
