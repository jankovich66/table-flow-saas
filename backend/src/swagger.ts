import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** U produkciji je dokumentacija javna samo ako se izričito uključi. */
export function setupSwagger(app: INestApplication): void {
  const { NODE_ENV, SWAGGER_ENABLED } = process.env;
  if (NODE_ENV === 'production' && SWAGGER_ENABLED !== 'true') return;

  const config = new DocumentBuilder()
    .setTitle('Table Flow API')
    .setDescription('Rezervacije i prikaz stolova uživo')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('api/docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
