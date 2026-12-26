import { Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import {
  FloorLayoutUpdatedEvent,
  RestaurantUpdatedEvent,
  RoomAck,
  TableStatusChangedEvent,
} from '../models/api.models';

export type ConnectionStatus = 'connecting' | 'online' | 'offline';

export type RealtimeMessage =
  /** Ulazak u sobu, i posle svakog ponovnog povezivanja. */
  | { type: 'joined' }
  | { type: 'changed'; event: TableStatusChangedEvent }
  /** Stolovi, zone ili podešavanja lokala su promenjeni i treba ih ponovo učitati. */
  | { type: 'reload' }
  /** Računi ili cenovnik su promenjeni; zanima samo kase. */
  | { type: 'pos' };

interface ServerEvents {
  tableStatusChanged: (event: TableStatusChangedEvent) => void;
  floorLayoutUpdated: (event: FloorLayoutUpdatedEvent) => void;
  restaurantUpdated: (event: RestaurantUpdatedEvent) => void;
  posOrderUpdated: (event: { restaurantId: string }) => void;
}

interface ClientEvents {
  joinRestaurant: (payload: { restaurantId: string }, ack: (response: RoomAck) => void) => void;
}

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly connection = signal<ConnectionStatus>('connecting');
  readonly status = this.connection.asReadonly();

  /** Prati restoran dok postoji pretplata; odjava prekida vezu. */
  watch(restaurantId: string): Observable<RealtimeMessage> {
    return new Observable((subscriber) => {
      this.connection.set('connecting');
      const socket: Socket<ServerEvents, ClientEvents> = io(environment.apiUrl);

      socket.on('connect', () => {
        socket.emit('joinRestaurant', { restaurantId }, (ack) => {
          this.connection.set(ack.ok ? 'online' : 'offline');
          if (ack.ok) subscriber.next({ type: 'joined' });
        });
      });
      socket.on('disconnect', () => this.connection.set('offline'));
      socket.on('connect_error', () => this.connection.set('offline'));
      socket.on('tableStatusChanged', (event) => subscriber.next({ type: 'changed', event }));

      socket.on('floorLayoutUpdated', () => subscriber.next({ type: 'reload' }));
      socket.on('restaurantUpdated', () => subscriber.next({ type: 'reload' }));

      socket.on('posOrderUpdated', () => subscriber.next({ type: 'pos' }));

      return () => {
        socket.removeAllListeners();
        socket.disconnect();
      };
    });
  }
}
