import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { PosApi } from '../../core/api/pos.api';
import { AuthStore } from '../../core/auth/auth.store';
import { Report } from '../../core/models/api.models';
import { RealtimeMessage, RealtimeService } from '../../core/realtime/realtime.service';
import { businessDate, periodOf } from './period';
import { ReportsPage } from './reports.page';

const today = businessDate(new Date(), '00:00');
const report = (changes: Partial<Report> = {}): Report => ({
  from: today,
  to: today,
  dayStartsAt: '00:00',
  totals: { revenueRsd: 12_000, paidOrders: 8, averageRsd: 1500, discountRsd: 340 },
  payments: { CASH: 9000, CARD: 3000, OTHER: 0 },
  staff: [
    {
      userId: 'u1',
      name: 'Mika',
      revenueRsd: 12_000,
      paidOrders: 8,
      payments: { CASH: 9000, CARD: 3000, OTHER: 0 },
      openedOrders: 9,
    },
  ],
  topItems: [{ menuItemId: 'm1', name: 'Espreso', quantity: 41, revenueRsd: 7380 }],
  reservations: { confirmed: 1, seated: 2, walkIn: 7, noShow: 3, cancelled: 4 },
  openOrders: { count: 2, totalRsd: 1450 },
  ...changes,
});

describe('Period izveštaja', () => {
  it('računa brze filtere', () => {
    expect(periodOf('today', '2027-03-01')).toEqual({ from: '2027-03-01', to: '2027-03-01' });
    expect(periodOf('yesterday', '2027-03-01')).toEqual({ from: '2027-02-28', to: '2027-02-28' });
    expect(periodOf('week', '2027-03-01')).toEqual({ from: '2027-02-23', to: '2027-03-01' });
    expect(periodOf('month', '2027-03-15')).toEqual({ from: '2027-03-01', to: '2027-03-15' });
  });

  it('posle ponoći još traje radni dan kada je smena počela', () => {
    const night = new Date('2027-01-15T23:30:00Z');
    expect(businessDate(night, '18:00')).toBe('2027-01-15');
    expect(businessDate(night, '00:00')).toBe('2027-01-16');
  });
});

describe('Izveštaji / Pazar', () => {
  let api: jasmine.SpyObj<PosApi>;
  let messages: Subject<RealtimeMessage>;
  let fixture: ComponentFixture<ReportsPage>;
  let root: HTMLElement;

  beforeEach(() => {
    messages = new Subject();
    api = jasmine.createSpyObj<PosApi>('PosApi', ['report']);
    api.report.and.returnValue(of(report()));
    TestBed.configureTestingModule({
      providers: [
        { provide: PosApi, useValue: api },
        {
          provide: AuthStore,
          useValue: { user: () => ({ restaurant: { id: 'v1', name: 'Kafe Trg' } }) },
        },
        {
          provide: RealtimeService,
          useValue: { status: signal('online'), watch: () => messages },
        },
      ],
    });
  });

  function render() {
    fixture = TestBed.createComponent(ReportsPage);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }
  const text = () => root.textContent!.replace(/\s+/g, ' ');
  const click = (label: string) => {
    [...root.querySelectorAll('button')]
      .find((button) => button.textContent!.includes(label))!
      .click();
    fixture.detectChanges();
  };

  it('otvara današnji pazar sa podelama i nenaplaćenim računima', () => {
    render();
    expect(api.report).toHaveBeenCalledOnceWith(undefined);
    for (const part of ['12.000 RSD', '75%', '9.000 RSD', 'Mika', 'Espreso', '41', '1.450 RSD']) {
      expect(text()).toContain(part);
    }
  });

  it('za prošli period ne prikazuje trenutno nenaplaćeno', () => {
    render();
    const period = periodOf('yesterday', today);
    api.report.and.returnValue(of(report(period)));
    click('Juče');
    expect(api.report.calls.mostRecent().args).toEqual([period]);
    expect(text()).not.toContain('Još nenaplaćeno');
  });

  it('osvežava se posle naplate samo dok period traje', () => {
    jasmine.clock().withMock(() => {
      jasmine.clock().mockDate();
      render();
      messages.next({ type: 'pos' });
      messages.next({ type: 'pos' });
      jasmine.clock().tick(600);
      expect(api.report).toHaveBeenCalledTimes(2);
      api.report.and.returnValue(of(report({ from: '2020-01-01', to: '2020-01-01' })));
      click('Juče');
      messages.next({ type: 'pos' });
      jasmine.clock().tick(600);
      expect(api.report).toHaveBeenCalledTimes(3);
    });
  });

  it('obrnut period ne šalje serveru', () => {
    render();
    const [from, to] = root.querySelectorAll<HTMLInputElement>('input[type=date]');
    from.value = '2027-02-01';
    to.value = '2027-01-01';
    click('Prikaži');
    expect(text()).toContain('Početni datum mora biti pre krajnjeg');
    expect(api.report).toHaveBeenCalledTimes(1);
    to.value = '2027-02-10';
    click('Prikaži');
    expect(api.report.calls.mostRecent().args).toEqual([{ from: '2027-02-01', to: '2027-02-10' }]);
  });

  it('grešku prikazuje uz mogućnost ponovnog pokušaja', () => {
    api.report.and.returnValue(throwError(() => new Error()));
    render();
    api.report.and.returnValue(of(report()));
    click('Pokušaj ponovo');
    expect(text()).toContain('12.000 RSD');
  });
});
