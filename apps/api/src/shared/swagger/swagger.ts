import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import type { HttpSettings } from '@config/app-config';

export function setupSwagger(
  app: NestFastifyApplication,
  settings: HttpSettings,
): void {
  if (settings.nodeEnv === 'production' || !settings.swaggerEnabled) return;

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('NFS-e Nacional API')
      .setDescription(
        'Independent open-source National NFS-e API. Not production ready.',
      )
      .setVersion('0.1.0')
      .addBearerAuth()
      .build(),
  );

  app
    .getHttpAdapter()
    .get('/openapi.json', (_request, reply) => reply.send(document));
  SwaggerModule.setup('api/docs', app, document);
}
