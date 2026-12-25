import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { FloorLayoutApi } from '../../core/api/floor-layout.api';
import { LayoutTable, LayoutZone } from '../../core/models/api.models';
import {
  applyChange,
  applyFixtureChange,
  DraftFixture,
  DraftTable,
  findProblems,
  moveTo,
  placeNewFixture,
  placeNewTable,
  resizeTo,
  toDraft,
} from './draft';
import { EditorCanvas } from './editor-canvas';
import { EditorStore } from './editor.store';
import { isInsideCanvas, tablesOverlap } from './layout-geometry';

function table(tableNumber: number, x: number, change: Partial<LayoutTable> = {}): LayoutTable {
  return {
    id: `t${tableNumber}`,
    tableNumber,
    capacity: 4,
    shape: 'ROUND',
    x,
    y: 50,
    width: 90,
    height: 90,
    rotation: 0,
    ...change,
  };
}
const draft = (...tables: LayoutTable[]): DraftTable[] => toDraft(tables);

describe('Nacrt rasporeda', () => {
  it('pomeranje se hvata na mrežu i ne izlazi sa platna', () => {
    const [round] = draft(table(1, 50));
    expect(moveTo(round, 104, 196)).toEqual({ ...round, x: 100, y: 200 });
    expect(moveTo(round, -500, 900)).toEqual({ ...round, x: 20, y: 390 });

    const [rotated] = draft(
      table(1, 50, { shape: 'RECTANGLE', width: 150, height: 60, rotation: 45 }),
    );
    const corner = moveTo(rotated, 900, -100);
    expect(isInsideCanvas(corner)).toBeTrue();
    expect(corner.x % 10).toBe(0);
    expect(corner.y % 10).toBe(0);
  });

  it('veći kapacitet uvećava sto, a okrugli ostaje krug', () => {
    const [round] = draft(table(1, 50));
    const large = applyChange(round, { capacity: 16 });
    expect(large.width).toBe(130);
    expect(large.height).toBe(130);
    expect(applyChange(round, { width: 120 }).height).toBe(120);

    const [long] = draft(
      table(1, 50, { shape: 'RECTANGLE', width: 160, height: 80, rotation: 45 }),
    );
    const converted = applyChange(long, { shape: 'ROUND' });
    expect([converted.width, converted.height, converted.rotation]).toEqual([80, 80, 0]);
  });

  it('prijavljuje oba stola koja se preklapaju i zauzete brojeve', () => {
    const tables = draft(table(1, 50), table(2, 150), table(3, 500));
    const problems = findProblems(tables, [], new Set([3]));
    expect(problems.get('t1')).toEqual(['Preklapa se sa: 2.']);
    expect(problems.get('t2')).toEqual(['Preklapa se sa: 1.']);
    expect(problems.get('t3')).toEqual(['Broj stola postoji u drugoj zoni.']);
  });

  it('nov sto staje na slobodno mesto, dok ga ima', () => {
    const tables = draft();
    for (let n = 1; ; n++) {
      const next = placeNewTable(tables, [], n, `k${n}`);
      if (!next) break;
      expect(isInsideCanvas(next)).toBeTrue();
      expect(tables.some((t) => tablesOverlap(t, next))).toBeFalse();
      tables.push(next);
    }
    expect(tables.length).toBeGreaterThanOrEqual(15);
  });
});

describe('Elementi sale', () => {
  const wall: DraftFixture = {
    key: 'zid',
    type: 'WALL',
    label: '',
    x: 200,
    y: 100,
    width: 100,
    height: 20,
    rotation: 0,
  };

  it('promena veličine zadržava suprotnu ivicu', () => {
    expect(resizeTo(wall, { x: 352, y: 999 }, 'right')).toEqual({ ...wall, width: 150 });
    expect(resizeTo(wall, { x: 0, y: 161 }, 'bottom')).toEqual({ ...wall, height: 60 });
    expect(resizeTo(wall, { x: 0, y: 0 }, 'corner')).toEqual({ ...wall, width: 10, height: 10 });
  });

  it('promena veličine prati rotaciju', () => {
    // Uspravan zid ide od y=60 do y=160; donji kraj se vuče do 210.
    const longer = resizeTo({ ...wall, rotation: 90 }, { x: 250, y: 210 }, 'right');
    expect(longer.width).toBe(150);
    expect(longer.x + longer.width / 2).toBe(250);
    expect(longer.y + longer.height / 2 - longer.width / 2).toBe(60);
  });

  it('rotiran zid uz ivicu ostaje u sali', () => {
    const turned = applyFixtureChange({ ...wall, y: 0, width: 200, height: 10 }, { rotation: 90 });
    expect(findProblems([], [turned], new Set()).size).toBe(0);
    expect(applyFixtureChange(wall, { label: 'Zid' })).toEqual({ ...wall, label: 'Zid' });
  });

  it('sto na elementu je greška, a stolice smeju do njega', () => {
    const beside = draft(table(1, 200, { y: 120 }));
    expect(findProblems(beside, [wall], new Set()).size).toBe(0);
    const onTop = draft(table(1, 200, { y: 110 }));
    expect(findProblems(onTop, [wall], new Set()).get('t1')).toEqual(['Stoji na elementu: Zid.']);
  });

  it('nov element zaobilazi stolove i druge elemente', () => {
    const tables = draft(table(1, 20, { y: 20 }));
    const bar = placeNewFixture(tables, [], 'BAR', 'a');
    const second = bar && placeNewFixture(tables, [bar], 'BAR', 'b');
    expect(bar && findProblems(tables, [bar], new Set()).size).toBe(0);
    expect(second).not.toBeNull();
    expect([second?.x, second?.y]).not.toEqual([bar?.x, bar?.y]);
  });
});

describe('EditorStore', () => {
  const garden: LayoutZone = {
    id: 'basta',
    name: 'Bašta',
    layoutVersion: 1,
    tables: [table(7, 50)],
    fixtures: [],
  };
  const hall: LayoutZone = {
    id: 'sala',
    name: 'Sala',
    layoutVersion: 3,
    tables: [table(1, 50), table(2, 250)],
    fixtures: [],
  };
  let api: jasmine.SpyObj<FloorLayoutApi>;
  let store: EditorStore;

  beforeEach(() => {
    api = jasmine.createSpyObj<FloorLayoutApi>('FloorLayoutApi', [
      'load',
      'save',
      'createZone',
      'deleteZone',
    ]);
    api.load.and.returnValue(of([garden, hall]));
    TestBed.configureTestingModule({
      providers: [EditorStore, { provide: FloorLayoutApi, useValue: api }],
    });
    store = TestBed.inject(EditorStore);
  });

  it('otvara zonu sa stolom 1, bez nesačuvanih izmena', () => {
    expect(store.activeZone()?.id).toBe('sala');
    expect(store.dirty()).toBeFalse();
    expect(store.canSave()).toBeFalse();
  });

  it('preklapanje sprečava čuvanje, a povratak na mesto poništava izmenu', () => {
    store.move('t2', 150, 50);
    expect(store.dirty()).toBeTrue();
    expect(store.canSave()).toBeFalse();
    store.save();
    expect(api.save).not.toHaveBeenCalled();

    store.move('t2', 250, 50);
    expect(store.dirty()).toBeFalse();
  });

  it('ne gubi korake kada strelice stižu brže od prikaza', () => {
    const fixture = TestBed.createComponent(EditorCanvas);
    fixture.componentRef.setInput('tables', store.tables());
    fixture.componentRef.setInput('fixtures', []);
    fixture.componentRef.setInput('selectedKey', 't2');
    fixture.componentRef.setInput('problems', store.problems());
    fixture.componentInstance.nudged.subscribe(({ key, dx, dy }) => store.nudge(key, dx, dy));
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const element = host.querySelector('[data-table="2"]');
    for (let i = 0; i < 5; i++) {
      element?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    }
    expect(store.tables()[1].x).toBe(300);
  });

  it('šalje verziju, nove stolove bez ID-a i obrisane ID-eve', () => {
    const saved: LayoutZone = {
      ...hall,
      layoutVersion: 4,
      tables: [table(1, 50), table(8, 200, { id: 'novi-id' })],
      fixtures: [],
    };
    api.save.and.returnValue(of(saved));
    store.remove('t2');
    store.add();
    expect(store.selected()?.tableNumber).toBe(8);
    store.save();

    const [zoneId, request] = api.save.calls.mostRecent().args;
    expect(zoneId).toBe('sala');
    expect(request.version).toBe(3);
    expect(request.deletedIds).toEqual(['t2']);
    expect(request.tables.map((t) => t.id)).toEqual(['t1', undefined]);
    expect(Object.keys(request.tables[0])).not.toContain('key');

    expect(store.dirty()).toBeFalse();
    expect(store.activeZone()?.layoutVersion).toBe(4);
    expect(store.selected()?.id).toBe('novi-id');
    expect(store.message()).toContain('sačuvan');
  });

  it('šalje elemente i zadržava izbor postojećeg', () => {
    const bar = {
      id: 'sank',
      type: 'BAR' as const,
      label: 'Šank',
      x: 500,
      y: 300,
      width: 200,
      height: 40,
      rotation: 0,
    };
    api.load.and.returnValue(of([{ ...hall, fixtures: [bar] }]));
    api.save.and.returnValue(of({ ...hall, fixtures: [{ ...bar, x: 510 }] }));
    store.load();
    expect(store.dirty()).toBeFalse();
    store.select('sank');
    store.nudge('sank', 10, 0);
    store.addFixture('WALL');
    store.remove(store.selectedFixture()?.key ?? '');
    store.select('sank');
    store.save();

    const [, request] = api.save.calls.mostRecent().args;
    expect(request.fixtures).toEqual([{ ...bar, x: 510 }]);
    expect(store.selectedFixture()?.id).toBe('sank');
    expect(store.dirty()).toBeFalse();
  });

  it('409 zadržava izmene i nudi ponovno učitavanje', () => {
    api.save.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Promenjeno' } })),
    );
    store.move('t2', 400, 50);
    store.save();
    expect(store.error()).toBe('Promenjeno');
    expect(store.conflict()).toBeTrue();
    expect(store.dirty()).toBeTrue();
  });

  it('tokom čuvanja nema izmena ni drugog slanja', () => {
    api.save.and.returnValue(NEVER);
    store.move('t2', 400, 50);
    store.save();
    store.move('t2', 500, 50);
    store.save();
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(store.tables()[1].x).toBe(400);
  });
});
