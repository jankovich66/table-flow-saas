import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { corsOrigins } from './common/cors';
import { validationMessages } from './common/validation-messages';

/** Podešavanja koja dele aplikacija i e2e testovi. */
export function configureApp(app: INestApplication): void {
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
