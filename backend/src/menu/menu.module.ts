import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MenuAdminController } from './menu-admin.controller';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [AuthModule],
  controllers: [MenuController, MenuAdminController],
  providers: [MenuService],
})
export class MenuModule {}
