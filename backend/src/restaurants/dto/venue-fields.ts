import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';

export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Neobavezna polja lokala, ista pri registraciji i u podešavanjima. */
export const VenueDescription = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 }),
    IsOptional(),
    IsString(),
    MaxLength(500),
  );

export const LastSeatingTime = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, example: '22:00' }),
    IsOptional(),
    Matches(TIME, { message: 'Poslednji prijem mora biti u obliku HH:mm' }),
  );

export const VenueImageUrl = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: String,
      nullable: true,
      format: 'uri',
      description: 'Samo https',
    }),
    IsOptional(),
    MaxLength(500),
    IsUrl(
      { protocols: ['https'], require_protocol: true },
      { message: 'Link slike mora biti ispravna https adresa' },
    ),
  );
