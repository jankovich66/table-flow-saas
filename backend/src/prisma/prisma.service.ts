import 'dotenv/config';
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL nije podešen (vidi .env.example)');
    }
    super({
      adapter: new PrismaPg({ connectionString }),
      // Tajne se čitaju samo izričito, da ne dospeju u odgovor servera.
      omit: {
        restaurant: { externalPosKeyHash: true },
        reservation: { manageToken: true, code: true },
        restaurantTable: { qrToken: true },
        user: { posPinHash: true },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
