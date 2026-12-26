import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import { APP_CONFIG, AppConfig } from '@config/app-config';

const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-access-token"]',
  'req.headers["idempotency-key"]',
  'req.headers["x-backup-password"]',
  'req.body',
  'res.body',
  'body',
  'certificate',
  'password',
  'secret',
  'signedXml',
  'nfseXml',
];

@Global()
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          autoLogging: false,
          level: config.http.logLevel,
          serializers: {
            req(request: { method?: string; url?: string }) {
              return {
                method: request.method,
                url: request.url?.split('?')[0],
              };
            },
            res(response: { statusCode?: number }) {
              return { statusCode: response.statusCode };
            },
          },
          redact: { paths: REDACTED_PATHS, censor: '[REDACTED]' },
          transport:
            config.http.nodeEnv === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
        },
      }),
    }),
  ],
  exports: [LoggerModule],
})
export class AppLoggerModule {}
