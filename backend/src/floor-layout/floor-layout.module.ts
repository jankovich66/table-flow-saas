import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { FloorLayoutController } from './floor-layout.controller';
import { FloorLayoutService } from './floor-layout.service';

@Module({
  imports: [AuthModule, RealtimeModule, ReservationsModule],
  controllers: [FloorLayoutController],
  providers: [FloorLayoutService],
})
export class FloorLayoutModule {}
