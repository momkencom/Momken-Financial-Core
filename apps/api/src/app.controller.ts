import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health/health.service';

@Controller('health')
export class AppController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok' }> {
    if (!(await this.health.isReady())) {
      throw new ServiceUnavailableException({ status: 'error', dependency: 'database' });
    }
    return { status: 'ok' };
  }
}
