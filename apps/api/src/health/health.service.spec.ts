import { HealthService } from './health.service';
import { DatabaseService } from '../database/database.service';

describe('HealthService', () => {
  it('reports ready when the configured database answers a ping', async () => {
    const database = { ping: jest.fn().mockResolvedValue(undefined) } as unknown as DatabaseService;
    await expect(new HealthService(database).isReady()).resolves.toBe(true);
    expect(database.ping).toHaveBeenCalledTimes(1);
  });

  it('reports not ready when the database ping fails', async () => {
    const database = { ping: jest.fn().mockRejectedValue(new Error('database unavailable')) } as unknown as DatabaseService;
    await expect(new HealthService(database).isReady()).resolves.toBe(false);
  });
});
