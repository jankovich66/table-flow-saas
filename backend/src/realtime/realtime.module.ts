import { Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';
import { TableStatusNotifier } from './table-status-notifier.service';

@Module({
  providers: [RealtimeGateway, TableStatusNotifier],
  exports: [TableStatusNotifier],
})
export class RealtimeModule {}
