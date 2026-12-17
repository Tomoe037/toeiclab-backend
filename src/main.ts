import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { DataSource } from 'typeorm';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // A vocabulary word can contain two MySQL TEXT fields in the same request.
  app.useBodyParser('json', { limit: '1mb' });
  // Trong hàm bootstrap()
  const result: unknown = await app.get(DataSource).query('SELECT 1 AS ok');
  console.log('Kết quả kiểm tra MySQL:', result);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap().catch((error: unknown) => {
  console.error('Khởi động NestJS thất bại:', error);
  process.exit(1);
});
