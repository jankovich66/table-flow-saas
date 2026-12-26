import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { MenuAdminController } from './menu-admin.controller';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [AuthModule, RealtimeModule],
  controllers: [MenuController, MenuAdminController],
  providers: [MenuService],
  exports: [MenuService],
})
export class MenuModule {}
