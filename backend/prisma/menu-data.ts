import type { Prisma } from '../src/generated/prisma/client';

/** Naziv, cena u dinarima i, ako se prate, zalihe. */
type ItemSeed = [name: string, priceRsd: number, stock?: number];
type MenuSeed = Record<string, ItemSeed[]>;

const COFFEES: ItemSeed[] = [
  ['Domaća kafa', 150],
  ['Espreso', 180],
  ['Espreso sa mlekom', 200],
  ['Kapućino', 230],
  ['Nes kafa', 240],
];

const SOFT_DRINKS: ItemSeed[] = [
  ['Kisela voda 0,25 l', 160],
  ['Negazirana voda 0,33 l', 160],
  ['Koka-kola 0,25 l', 230],
  ['Domaća limunada', 260],
  ['Sok od jabuke 0,2 l', 230],
];

/** Test lokali po adresi; ostali lokali se nikad ne diraju. */
export const MENUS: Record<string, MenuSeed> = {
  'kafana-stara-srbija': {
    Kafe: COFFEES,
    'Bezalkoholna pića': SOFT_DRINKS,
    Piva: [
      ['Točeno svetlo 0,3 l', 240],
      ['Točeno svetlo 0,5 l', 320],
      ['Jelen 0,5 l', 300, 48],
      ['Zaječarsko 0,5 l', 310, 36],
    ],
    'Glavna jela': [
      ['Ćevapi 300 g', 890],
      ['Pljeskavica sa kajmakom', 950],
      ['Karađorđeva šnicla', 1290],
      ['Teleća čorba', 420],
      ['Mešano meso za dvoje', 2600],
      ['Šopska salata', 420],
    ],
  },
  'bistro-terasa': {
    Kafe: COFFEES,
    'Bezalkoholna pića': SOFT_DRINKS,
    Piva: [
      ['Točeno svetlo 0,3 l', 280],
      ['Craft IPA 0,33 l', 420, 24],
      ['Bezalkoholno pivo 0,33 l', 290, 24],
    ],
    'Glavna jela': [
      ['Pasta sa pesto sosom', 980],
      ['Rižoto sa pečurkama', 1050],
      ['Pileći file na žaru', 1150],
      ['Losos sa povrćem', 1890],
      ['Cezar salata', 890],
    ],
  },
  'kafeterija-trg': {
    Kafe: [
      ...COFFEES,
      ['Flat white', 270],
      ['Ledena kafa', 320],
      ['Kafa bez kofeina', 210],
    ],
    'Čajevi i topla čokolada': [
      ['Čaj od nane', 180],
      ['Zeleni čaj', 200],
      ['Topla čokolada', 290],
    ],
    'Bezalkoholna pića': [...SOFT_DRINKS, ['Ceđena pomorandža 0,3 l', 340]],
    Piva: [
      ['Svetlo pivo 0,33 l', 280, 24],
      ['Bezalkoholno pivo 0,33 l', 270, 24],
    ],
    'Kolači i sendviči': [
      ['Čizkejk', 390, 8],
      ['Čokoladna torta', 380, 10],
      ['Kroasan sa puterom', 220, 15],
      ['Sendvič sa pršutom', 430],
    ],
  },
};

/**
 * Dodaje cenovnik samo test lokalima koji nemaju nijednu kategoriju, ni
 * arhiviranu. Ništa postojeće ne menja. Vraća adrese dopunjenih lokala.
 */
export async function addMissingMenus(
  tx: Prisma.TransactionClient,
  only?: string,
): Promise<string[]> {
  if (only && !(only in MENUS)) {
    throw new Error(`Seed nema cenovnik za lokal "${only}"`);
  }
  const venues = await tx.restaurant.findMany({
    where: {
      slug: { in: only ? [only] : Object.keys(MENUS) },
      menuCategories: { none: {} },
    },
    select: { id: true, slug: true },
    orderBy: { slug: 'asc' },
  });
  for (const { id: restaurantId, slug } of venues) {
    for (const [sortOrder, [name, items]] of Object.entries(
      MENUS[slug],
    ).entries()) {
      const category = await tx.menuCategory.create({
        data: { restaurantId, name, sortOrder },
      });
      await tx.menuItem.createMany({
        data: items.map(([itemName, priceRsd, stockQuantity]) => ({
          restaurantId,
          categoryId: category.id,
          name: itemName,
          priceRsd,
          trackStock: stockQuantity !== undefined,
          stockQuantity,
        })),
      });
    }
  }
  return venues.map(({ slug }) => slug);
}
