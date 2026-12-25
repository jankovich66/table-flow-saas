import { INestApplication, ValidationPipe } from '@nestjs/common';
import { corsOrigins } from './common/cors';

/** Podešavanja koja dele aplikacija i e2e testovi. */
export function configureApp(app: INestApplication): void {
  app.enableCors({ origin: corsOrigins(), credentials: true });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
}
