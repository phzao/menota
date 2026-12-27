import { HealthService } from './health.service';

describe('HealthService', () => {
  it('reports local readiness without external dependencies', () => {
    expect(new HealthService().getStatus()).toEqual({ status: 'ok' });
  });
});
