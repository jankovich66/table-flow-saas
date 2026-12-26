import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUniqueViolation } from '../common/prisma-errors';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  MenuCategoryDto,
  MenuItemDto,
  NewMenuCategoryDto,
  NewMenuItemDto,
  UpdateMenuCategoryDto,
  UpdateMenuItemDto,
} from './dto/menu.dto';

const ITEM_FIELDS = {
  id: true,
  categoryId: true,
  name: true,
  priceRsd: true,
  sku: true,
  isAvailable: true,
  trackStock: true,
  stockQuantity: true,
} as const satisfies Prisma.MenuItemSelect;

const CATEGORY_FIELDS = {
  id: true,
  name: true,
  sortOrder: true,
  items: {
    where: { archivedAt: null },
    select: ITEM_FIELDS,
  },
} as const satisfies Prisma.MenuCategorySelect;

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async get(restaurantId: string): Promise<MenuCategoryDto[]> {
    const categories = await this.prisma.menuCategory.findMany({
      where: { restaurantId, active: true },
      select: CATEGORY_FIELDS,
    });
    return categories
      .map(withSortedItems)
      .sort((a, b) => a.sortOrder - b.sortOrder || byName(a, b));
  }

  async createCategory(
    restaurantId: string,
    { name }: NewMenuCategoryDto,
  ): Promise<MenuCategoryDto> {
    const { _max } = await this.prisma.menuCategory.aggregate({
      where: { restaurantId, active: true },
      _max: { sortOrder: true },
    });
    const sortOrder = (_max.sortOrder ?? -1) + 1;
    return this.prisma.menuCategory
      .create({
        data: { restaurantId, name, sortOrder },
        select: CATEGORY_FIELDS,
      })
      .catch(rethrowTaken('Kategorija sa ovim nazivom već postoji'));
  }

  async updateCategory(
    restaurantId: string,
    id: string,
    { name }: UpdateMenuCategoryDto,
  ): Promise<MenuCategoryDto> {
    const [category] = await this.prisma.menuCategory
      .updateManyAndReturn({
        where: { id, restaurantId, active: true },
        data: { name },
        select: { id: true },
      })
      .catch(rethrowTaken('Kategorija sa ovim nazivom već postoji'));
    if (!category) {
      throw categoryNotFound();
    }
    return withSortedItems(
      await this.prisma.menuCategory.findUniqueOrThrow({
        where: { id },
        select: CATEGORY_FIELDS,
      }),
    );
  }

  async reorderCategories(restaurantId: string, ids: string[]): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // Isti redosled zaključavanja, da dve istovremene izmene ne zapnu.
      const current = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "MenuCategory"
        WHERE "restaurantId" = ${restaurantId}::uuid AND "active"
        ORDER BY "id" FOR UPDATE`;
      const known = new Set(current.map(({ id }) => id));
      if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
        throw new ConflictException(
          'Kategorije su u međuvremenu promenjene. Proveri redosled i pokušaj ponovo.',
        );
      }
      for (const [sortOrder, id] of ids.entries()) {
        await tx.menuCategory.update({ where: { id }, data: { sortOrder } });
      }
    });
  }

  async archiveCategory(restaurantId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockCategory(tx, restaurantId, id);
      const items = await tx.menuItem.count({
        where: { categoryId: id, archivedAt: null },
      });
      if (items > 0) {
        throw new ConflictException(
          'Kategorija ima artikle. Prvo ih premesti ili obriši.',
        );
      }
      await tx.menuCategory.update({ where: { id }, data: { active: false } });
    });
  }

  async createItem(
    restaurantId: string,
    dto: NewMenuItemDto,
  ): Promise<MenuItemDto> {
    assertStock(dto.trackStock ?? false, dto.stockQuantity ?? null);
    return this.prisma
      .$transaction(async (tx) => {
        await lockCategory(tx, restaurantId, dto.categoryId);
        return tx.menuItem.create({
          data: { ...dto, restaurantId },
          select: ITEM_FIELDS,
        });
      })
      .catch(rethrowTaken('Artikal sa ovom šifrom već postoji'));
  }

  async updateItem(
    restaurantId: string,
    id: string,
    dto: UpdateMenuItemDto,
  ): Promise<MenuItemDto> {
    return this.prisma
      .$transaction(async (tx) => {
        const [item] = await tx.$queryRaw<
          Pick<MenuItemDto, 'categoryId' | 'trackStock' | 'stockQuantity'>[]
        >`
          SELECT "categoryId", "trackStock", "stockQuantity" FROM "MenuItem"
          WHERE "id" = ${id}::uuid AND "restaurantId" = ${restaurantId}::uuid
            AND "archivedAt" IS NULL
          FOR UPDATE`;
        if (!item) {
          throw itemNotFound();
        }
        assertStock(
          dto.trackStock ?? item.trackStock,
          dto.stockQuantity === undefined
            ? item.stockQuantity
            : dto.stockQuantity,
        );
        if (dto.categoryId && dto.categoryId !== item.categoryId) {
          await lockCategory(tx, restaurantId, dto.categoryId);
        }
        return tx.menuItem.update({
          where: { id },
          data: dto,
          select: ITEM_FIELDS,
        });
      })
      .catch(rethrowTaken('Artikal sa ovom šifrom već postoji'));
  }

  async archiveItem(restaurantId: string, id: string): Promise<void> {
    const { count } = await this.prisma.menuItem.updateMany({
      where: { id, restaurantId, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (count === 0) {
      throw itemNotFound();
    }
  }
}

/** Poredak u bazi stavlja Č, Š i Ž iza Z, zato se ređa ovde. */
function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, 'sr-Latn');
}

function withSortedItems(category: MenuCategoryDto): MenuCategoryDto {
  return { ...category, items: category.items.toSorted(byName) };
}

/** Čuva da artikal ne uđe u kategoriju dok se ona arhivira. */
async function lockCategory(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  id: string,
): Promise<void> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "MenuCategory"
    WHERE "id" = ${id}::uuid AND "restaurantId" = ${restaurantId}::uuid
      AND "active"
    FOR UPDATE`;
  if (rows.length === 0) {
    throw categoryNotFound();
  }
}

function assertStock(trackStock: boolean, quantity: number | null): void {
  if (trackStock && quantity === null) {
    throw new BadRequestException('Upiši stanje zaliha da bi se pratilo');
  }
}

function rethrowTaken(message: string): (error: unknown) => never {
  return (error) => {
    throw isUniqueViolation(error) ? new ConflictException(message) : error;
  };
}

function categoryNotFound(): NotFoundException {
  return new NotFoundException('Kategorija ne postoji u ovom lokalu');
}

function itemNotFound(): NotFoundException {
  return new NotFoundException('Artikal ne postoji u ovom lokalu');
}
