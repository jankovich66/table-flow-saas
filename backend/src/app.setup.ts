import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { corsOrigins } from './common/cors';
import { trustedProxies } from './common/trust-proxy';
import { validationMessages } from './common/validation-messages';

/** Podešavanja koja dele aplikacija i e2e testovi. */
export function configureApp(app: INestApplication): void {
  (app as NestExpressApplication).set('trust proxy', trustedProxies());
  app.enableCors({ origin: corsOrigins(), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      // Nepoznato polje je greška: prećutno odbacivanje bi izgledalo kao
      // uspešno čuvanje, a podaci bi nestali.
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new BadRequestException(validationMessages(errors)),
    }),
  );
}
