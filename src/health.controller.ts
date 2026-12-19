import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

// Readiness for deploy checks. Reports only non-secret mode flags (mock vs real providers).
@Controller('health')
export class HealthController {
  constructor(private readonly db: DataSource) {}
  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    try {
      await this.db.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        database: 'down',
      });
    }
    const env = process.env;
    return {
      status: 'ok',
      database: 'up',
      modes: {
        auth: env.AUTH_MODE === 'session' ? 'session' : 'disabled',
        examStore: env.EXAM_STORE ?? 'disabled',
        content: env.CONTENT_PROVIDER ?? 'openai',
        tts: env.TTS_PROVIDER ?? 'default',
        planEnforcement: env.PLAN_ENFORCEMENT === 'true',
        assessment: 'unavailable',
      },
    };
  }
}
