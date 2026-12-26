import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MenuModule } from '../menu/menu.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { RestaurantsModule } from '../restaurants/restaurants.module';
import { OperatorService } from './operator.service';
import { OrderItemsService } from './order-items.service';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';
import { PosTablesService } from './pos-tables.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [
    AuthModule,
    RealtimeModule,
    ReservationsModule,
    RestaurantsModule,
    MenuModule,
  ],
  controllers: [PosController, ReportsController],
  providers: [
    OperatorService,
    ReportsService,
    PosService,
    PosTablesService,
    OrderItemsService,
  ],
})
export class PosModule {}
