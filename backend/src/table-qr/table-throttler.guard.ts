import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/** Gosti dele IP adresu lokala, pa se pokušaji broje za svaki sto posebno. */
@Injectable()
export class TableThrottlerGuard extends ThrottlerGuard {
  protected override getTracker({ ip, params }: Request): Promise<string> {
    return Promise.resolve(`${ip}|${String(params.token)}`);
  }
}
