import { BadRequestException } from '@nestjs/common';
import { LayoutTableInputDto } from './dto/floor-layout.dto';
import { fitsChairs, isInsideCanvas, tablesOverlap } from './layout-geometry';

/** Proverava raspored jedne zone nezavisno od baze. */
export function assertValidLayout(tables: LayoutTableInputDto[]): void {
  const numbers = tables.map((t) => t.tableNumber);
  const duplicates = numbers.filter((n, i) => numbers.indexOf(n) !== i);
  if (duplicates.length > 0) {
    fail('Broj stola se ponavlja', duplicates);
  }
  const ids = tables.flatMap((t) => t.id ?? []);
  if (new Set(ids).size !== ids.length) {
    throw new BadRequestException('Isti sto je poslat više puta');
  }

  for (const table of tables) {
    if (table.shape === 'ROUND' && table.width !== table.height) {
      fail('Okrugli sto mora imati istu širinu i visinu', [table.tableNumber]);
    }
    if (!fitsChairs(table, table.capacity)) {
      fail('Sto je premali za svoj broj mesta', [table.tableNumber]);
    }
    if (!isInsideCanvas(table)) {
      fail('Sto izlazi van plana sale', [table.tableNumber]);
    }
  }

  tables.forEach((a, i) => {
    const b = tables.slice(i + 1).find((other) => tablesOverlap(a, other));
    if (b) {
      fail('Stolovi se preklapaju', [a.tableNumber, b.tableNumber]);
    }
  });
}

function fail(reason: string, tableNumbers: number[]): never {
  const numbers = [...new Set(tableNumbers)];
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: `${reason}: ${numbers.join(', ')}`,
    tableNumbers: numbers,
  });
}
