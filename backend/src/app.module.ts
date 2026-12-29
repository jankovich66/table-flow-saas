import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { FloorLayoutModule } from './floor-layout/floor-layout.module';
import { HealthController } from './health/health.controller';
import { MenuModule } from './menu/menu.module';
import { PosIntegrationModule } from './pos-integration/pos-integration.module';
import { PosModule } from './pos/pos.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReservationsModule } from './reservations/reservations.module';
import { StaffModule } from './staff/staff.module';
import { TableQrModule } from './table-qr/table-qr.module';
import { RestaurantsModule } from './restaurants/restaurants.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    RestaurantsModule,
    ReservationsModule,
    FloorLayoutModule,
    StaffModule,
    MenuModule,
    PosModule,
    PosIntegrationModule,
    TableQrModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
