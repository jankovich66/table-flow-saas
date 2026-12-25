import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CHAIN_LOOKAHEAD_MINUTES } from '../realtime/table-status-notifier.service';
import { ReservationExpiryService } from '../reservations/reservation-expiry.service';
import {
  addMinutes,
  BLOCKING_STATUSES,
} from '../reservations/reservation-rules';
import { computeTableState } from '../reservations/table-status';
import {
  AvailabilityQueryDto,
  ListRestaurantsQueryDto,
} from './dto/restaurant-query.dto';
import { RestaurantAvailabilityDto, RestaurantDto } from './dto/restaurant.dto';

const RESTAURANT_FIELDS = {
  id: true,
  name: true,
  slug: true,
  description: true,
  address: true,
  city: true,
  openingTime: true,
  closingTime: true,
  lastSeatingTime: true,
  defaultReservationDurationMinutes: true,
  imageUrl: true,
} as const;

@Injectable()
export class RestaurantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expiry: ReservationExpiryService,
  ) {}

  findAll({ city, search }: ListRestaurantsQueryDto): Promise<RestaurantDto[]> {
    return this.prisma.restaurant.findMany({
      where: {
        // Nov restoran je vidljiv gostima tek kada ima šta da se rezerviše.
        tables: { some: { archivedAt: null } },
        ...(city && { city: { equals: city, mode: 'insensitive' } }),
        ...(search && {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        }),
      },
      select: RESTAURANT_FIELDS,
      orderBy: { name: 'asc' },
    });
  }

  async getAvailability(
    slug: string,
    query: AvailabilityQueryDto,
  ): Promise<RestaurantAvailabilityDto> {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug },
      select: RESTAURANT_FIELDS,
    });
    if (!restaurant) {
      throw new NotFoundException('Restoran ne postoji');
    }
    await this.expiry.expire({ restaurantId: restaurant.id });

    const startTime = new Date(query.dateTime);
    const endTime = addMinutes(
      startTime,
      query.durationMinutes ?? restaurant.defaultReservationDurationMinutes,
    );
    const [zones, fixtures, tables] = await Promise.all([
      this.prisma.floorZone.findMany({
        where: { restaurantId: restaurant.id, archivedAt: null },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.floorFixture.findMany({
        where: { zone: { restaurantId: restaurant.id, archivedAt: null } },
        orderBy: { id: 'asc' },
      }),
      this.prisma.restaurantTable.findMany({
        where: { restaurantId: restaurant.id, archivedAt: null },
        orderBy: { tableNumber: 'asc' },
        select: {
          id: true,
          zoneId: true,
          tableNumber: true,
          capacity: true,
          shape: true,
          x: true,
          y: true,
          width: true,
          height: true,
          rotation: true,
          reservations: {
            where: {
              status: { in: BLOCKING_STATUSES },
              endTime: { gt: startTime },
              startTime: { lt: addMinutes(endTime, CHAIN_LOOKAHEAD_MINUTES) },
            },
            select: {
              status: true,
              startTime: true,
              endTime: true,
              expiresAt: true,
            },
          },
        },
      }),
    ]);

    return {
      restaurant,
      startTime,
      endTime,
      zones,
      fixtures,
      tables: tables.map(({ reservations, ...table }) => ({
        ...table,
        ...computeTableState(reservations, { startTime, endTime }),
      })),
    };
  }
}
