import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthService } from './health/health.service';

@ApiTags('Health')
@Controller('health')
export class AppController {
  constructor(private readonly health: HealthService) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness probe' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Database readiness probe' })
  async ready(): Promise<{ status: 'ok' }> {
    if (!(await this.health.isReady())) {
      throw new ServiceUnavailableException({ status: 'error', dependency: 'database' });
    }
    return { status: 'ok' };
  }
}
