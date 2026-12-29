import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ReservationsModule } from '../reservations/reservations.module';
import { TableQrAdminController } from './table-qr-admin.controller';
import { TableQrController } from './table-qr.controller';
import { TableQrService } from './table-qr.service';

@Module({
  imports: [AuthModule, ReservationsModule],
  controllers: [TableQrController, TableQrAdminController],
  providers: [TableQrService],
})
export class TableQrModule {}
