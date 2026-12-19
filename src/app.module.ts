import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { HealthController } from './health.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PersonalizedModule } from './personalized/personalized.module';

@Module({
  imports: [
    ConfigModule.forRoot(),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'mysql',
        host: config.getOrThrow<string>('DB_HOST'),
        port: Number(config.getOrThrow<string>('DB_PORT')),
        username: config.getOrThrow<string>('DB_USER'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.getOrThrow<string>('DB_NAME'),
        ssl:
          config.get<string>('DB_SSL') === 'true'
            ? {
                rejectUnauthorized: true,
                ...(config.get<string>('DB_SSL_CA')
                  ? {
                      ca: config
                        .get<string>('DB_SSL_CA')!
                        .replace(/\\n/g, '\n'),
                    }
                  : {}),
              }
            : undefined,
        autoLoadEntities: true,
        synchronize: false,
      }),
    }),
    PersonalizedModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
