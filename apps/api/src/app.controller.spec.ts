import { Test } from '@nestjs/testing';
import { AppController } from './app.controller';
import { HealthService } from './health/health.service';

describe('AppController', () => {
  it('returns a live status without depending on database availability', async () => {
    const module = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: HealthService, useValue: { isReady: jest.fn() } }],
    }).compile();
    const response = module.get(AppController).live();
    expect(response).toEqual({ status: 'ok' });
    await module.close();
  });

  it('reports readiness only when the database is reachable', async () => {
    const health = { isReady: jest.fn().mockResolvedValue(true) };
    const module = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: HealthService, useValue: health }],
    }).compile();
    await expect(module.get(AppController).ready()).resolves.toEqual({ status: 'ok' });
    expect(health.isReady).toHaveBeenCalledTimes(1);
    await module.close();
  });

  it('does not report readiness when the database is unavailable', async () => {
    const health = { isReady: jest.fn().mockResolvedValue(false) };
    const module = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: HealthService, useValue: health }],
    }).compile();
    await expect(module.get(AppController).ready()).rejects.toThrow('Service Unavailable');
    await module.close();
  });
});
