import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import type { LoginResponseDto } from '../auth/dto/auth.dto';
import { hashPin } from '../auth/pin-hash';
import { PinAttempts } from './pin-attempts';

/** Zajednička kasa: sledeći radnik preuzima rad svojim PIN-om. */
@Injectable()
export class OperatorService {
  private readonly attempts = new PinAttempts();

  constructor(private readonly auth: AuthService) {}

  async switchTo(restaurantId: string, pin: string): Promise<LoginResponseDto> {
    if (!this.attempts.start(restaurantId)) {
      throw new HttpException(
        'Previše pogrešnih PIN-ova. Sačekaj 5 minuta ili se prijavi lozinkom.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    let session: LoginResponseDto | null;
    try {
      session = await this.auth.openPosSession(
        restaurantId,
        hashPin(restaurantId, pin),
      );
    } catch (error) {
      this.attempts.forgive(restaurantId);
      throw error;
    }
    // Ne 401: kasa bi zbog njega odjavila radnika koji je već prijavljen.
    if (!session) {
      throw new ForbiddenException('Pogrešan PIN');
    }
    this.attempts.forgive(restaurantId);
    return session;
  }
}
