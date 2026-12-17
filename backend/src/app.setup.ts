import { ValidationPipe, type INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ErrorFilter } from './common/error.filter.js';

/** Shared by main.ts and the e2e tests, so tests run the same configuration. */
export function configureApp(app: INestApplication) {
  // Render sits behind a proxy; without this every visitor shares one IP for rate limits.
  (app as NestExpressApplication).set('trust proxy', 1);
  app.use(helmet());
  app.setGlobalPrefix('api/v1', { exclude: ['mock-gateway/*path'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new ErrorFilter());
  return app;
}
