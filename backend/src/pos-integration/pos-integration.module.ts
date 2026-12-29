import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { PosIntegrationController } from './pos-integration.controller';
import { PosIntegrationService } from './pos-integration.service';
import { PosKeyAdminController } from './pos-key-admin.controller';
import { PosSilenceService } from './pos-silence.service';

@Module({
  imports: [AuthModule, RealtimeModule, RestaurantsModule],
  controllers: [PosIntegrationController, PosKeyAdminController],
  providers: [PosIntegrationService, PosSilenceService],
})
export class PosIntegrationModule {}
