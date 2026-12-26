import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import { corsOrigins } from '../common/cors';
import { PrismaService } from '../prisma/prisma.service';
import {
  FLOOR_LAYOUT_UPDATED,
  FloorLayoutUpdatedEvent,
} from './floor-layout-updated.event';
import {
  POS_ORDER_UPDATED,
  PosOrderUpdatedEvent,
} from './pos-order-updated.event';
import {
  RESTAURANT_UPDATED,
  RestaurantUpdatedEvent,
} from './restaurant-updated.event';
import {
  TABLE_STATUS_CHANGED,
  TableStatusChangedEvent,
} from './table-status-changed.event';

export type RoomAck =
  { ok: true; restaurantId: string } | { ok: false; error: string };

@WebSocketGateway({ cors: { origin: corsOrigins(), credentials: true } })
export class RealtimeGateway {
  @WebSocketServer()
  private readonly server!: Server;

  constructor(private readonly prisma: PrismaService) {}

  @SubscribeMessage('joinRestaurant')
  async joinRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<RoomAck> {
    const ack = await this.resolveRestaurant(payload);
    if (ack.ok) {
      await client.join(roomName(ack.restaurantId));
    }
    return ack;
  }

  @SubscribeMessage('leaveRestaurant')
  async leaveRestaurant(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<RoomAck> {
    const ack = await this.resolveRestaurant(payload);
    if (ack.ok) {
      await client.leave(roomName(ack.restaurantId));
    }
    return ack;
  }

  emitTableStatusChanged(event: TableStatusChangedEvent): void {
    this.server
      .to(roomName(event.restaurantId))
      .emit(TABLE_STATUS_CHANGED, event);
  }

  emitFloorLayoutUpdated(event: FloorLayoutUpdatedEvent): void {
    this.server
      .to(roomName(event.restaurantId))
      .emit(FLOOR_LAYOUT_UPDATED, event);
  }

  emitRestaurantUpdated(event: RestaurantUpdatedEvent): void {
    this.server
      .to(roomName(event.restaurantId))
      .emit(RESTAURANT_UPDATED, event);
  }

  emitPosOrderUpdated({ restaurantId }: PosOrderUpdatedEvent): void {
    this.server
      .to(roomName(restaurantId))
      .emit(POS_ORDER_UPDATED, { restaurantId });
  }

  private async resolveRestaurant(payload: unknown): Promise<RoomAck> {
    const { restaurantId, slug } = (payload ?? {}) as Record<string, unknown>;
    const where = isUUID(restaurantId)
      ? { id: restaurantId as string }
      : typeof slug === 'string' && slug.length > 0
        ? { slug }
        : null;
    if (!where) {
      return { ok: false, error: 'Pošalji ispravan restaurantId ili slug' };
    }

    const restaurant = await this.prisma.restaurant.findUnique({
      where,
      select: { id: true },
    });
    return restaurant
      ? { ok: true, restaurantId: restaurant.id }
      : { ok: false, error: 'Lokal ne postoji' };
  }
}

function roomName(restaurantId: string): string {
  return `restaurant:${restaurantId}`;
}
