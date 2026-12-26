import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import type { StaffRequest } from '../auth/staff.guard';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/** Posle svake uspešne izmene cenovnika kase ga ponovo učitavaju. */
@Injectable()
export class MenuUpdatedInterceptor implements NestInterceptor {
  constructor(private readonly gateway: RealtimeGateway) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<unknown>,
  ): Observable<unknown> {
    const { staff } = context.switchToHttp().getRequest<StaffRequest>();
    return next.handle().pipe(
      tap({
        complete: () => {
          if (staff) {
            this.gateway.emitPosOrderUpdated({
              restaurantId: staff.restaurant.id,
            });
          }
        },
      }),
    );
  }
}
