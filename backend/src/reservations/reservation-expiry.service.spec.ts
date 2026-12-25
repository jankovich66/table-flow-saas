import { Test } from '@nestjs/testing';
import { ReservationStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { TableStatusNotifier } from '../realtime/table-status-notifier.service';
import { ReservationExpiryService } from './reservation-expiry.service';

describe('ReservationExpiryService', () => {
  const updateManyAndReturn = jest.fn();
  const notify = jest.fn();
  let service: ReservationExpiryService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ReservationExpiryService,
        {
          provide: PrismaService,
          useValue: { reservation: { updateManyAndReturn } },
        },
        { provide: TableStatusNotifier, useValue: { notify } },
      ],
    }).compile();
    service = module.get(ReservationExpiryService);
  });

  it('otkazuje samo istekle HELD rezervacije i javlja svaku', async () => {
    const expired = [{ id: 'a' }, { id: 'b' }];
    updateManyAndReturn.mockResolvedValue(expired);

    await service.expire({ tableId: 't1' });

    expect(updateManyAndReturn).toHaveBeenCalledWith({
      where: {
        tableId: 't1',
        status: ReservationStatus.HELD,
        expiresAt: { lte: expect.any(Date) as Date },
      },
      data: { status: ReservationStatus.CANCELLED },
    });
    expect(notify.mock.calls).toEqual([
      [expired[0], 'EXPIRED'],
      [expired[1], 'EXPIRED'],
    ]);
  });

  it('greška baze ne obara periodični zadatak', async () => {
    updateManyAndReturn.mockRejectedValue(new Error('baza nije dostupna'));
    const module = service as unknown as { logger: { error: jest.Mock } };
    module.logger.error = jest.fn();

    await expect(service.cleanUp()).resolves.toBeUndefined();
    expect(module.logger.error).toHaveBeenCalled();
  });
});
