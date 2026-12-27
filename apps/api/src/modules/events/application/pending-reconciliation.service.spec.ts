import { Logger } from '@nestjs/common';

import type { KeyIdentity } from '@modules/access/domain/access.types';
import { IssuanceError } from '@modules/issuance/domain/issuance.types';
import type { PendingOperations } from '@modules/issuance/domain/ports/pending-operations';

import type { EventRepository } from '../domain/ports/event.repository';

import type { EventService } from './event.service';
import { PendingReconciliationService } from './pending-reconciliation.service';

const identity: KeyIdentity = {
  id: 'key',
  contributorIds: ['contributor'],
  permissions: [],
};

function consultation(id: string, unavailable: string | null = null) {
  return { view: { id }, unavailable };
}

function setup(operationIds: string[], eventIds: string[] = []) {
  const consultOperation = jest.fn(async (id: string) => consultation(id));
  const consultEvent = jest.fn(async (id: string) => consultation(id));
  const dueEvents = jest.fn(async () => eventIds);
  const service = new PendingReconciliationService(
    {
      due: async () => operationIds,
      consult: consultOperation,
    } as unknown as PendingOperations,
    { dueForReconciliation: dueEvents } as unknown as EventRepository,
    { consult: consultEvent } as unknown as EventService,
  );
  return { service, consultOperation, consultEvent, dueEvents };
}

describe('PendingReconciliationService', () => {
  let warnings: jest.SpyInstance;

  beforeEach(() => {
    warnings = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports an empty batch without a warning', async () => {
    const { service } = setup([]);

    await expect(service.reconcilePending(identity)).resolves.toEqual({
      operations: [],
      events: [],
      skipped: {},
      interruptedBy: null,
    });
    expect(warnings).not.toHaveBeenCalled();
  });

  it('continues after an item that changed and counts it by code', async () => {
    const { service, consultOperation } = setup(['a', 'b', 'c'], ['event']);
    consultOperation.mockRejectedValueOnce(new IssuanceError('not_found'));

    const result = await service.reconcilePending(identity);

    expect(result).toMatchObject({
      operations: [{ id: 'b' }, { id: 'c' }],
      events: [{ id: 'event' }],
      skipped: { not_found: 1 },
      interruptedBy: null,
    });
    expect(warnings).toHaveBeenCalledWith('Pending items skipped: not_found=1');
  });

  it('stops at a cause shared by the whole batch', async () => {
    const { service, consultOperation, dueEvents } = setup(['a', 'b']);
    consultOperation.mockRejectedValueOnce(
      new IssuanceError('not_ready', [
        {
          path: 'readiness',
          code: 'certificate_expired',
          message: 'certificate_expired',
        },
      ]),
    );

    const result = await service.reconcilePending(identity);

    expect(result.interruptedBy).toBe('certificate_expired');
    expect(consultOperation).toHaveBeenCalledTimes(1);
    expect(dueEvents).not.toHaveBeenCalled();
  });

  it('stops when SEFIN does not answer and keeps the views already read', async () => {
    const { service, consultOperation } = setup(['a', 'b', 'c']);
    consultOperation
      .mockResolvedValueOnce(consultation('a'))
      .mockResolvedValueOnce(consultation('b', 'network_error'));

    const result = await service.reconcilePending(identity);

    expect(result.operations).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(result.interruptedBy).toBe('network_error');
    expect(consultOperation).toHaveBeenCalledTimes(2);
  });

  it('propagates an unexpected error', async () => {
    const { service, consultOperation } = setup(['a']);
    consultOperation.mockRejectedValueOnce(new Error('Synthetic failure'));

    await expect(service.reconcilePending(identity)).rejects.toThrow(
      'Synthetic failure',
    );
  });
});
