import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IfSent } from '../../common/if-sent.decorator';
import { EmptyAs, Trim } from '../../common/transforms';

const MAX_PRICE_RSD = 10_000_000;
const MAX_STOCK = 1_000_000;
const PRICE_MESSAGE = `Cena mora biti ceo broj dinara od 0 do ${MAX_PRICE_RSD}`;
const STOCK_MESSAGE = `Stanje zaliha mora biti ceo broj od 0 do ${MAX_STOCK}`;

export class NewMenuCategoryDto {
  @ApiProperty({ maxLength: 60, example: 'Kafe' })
  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Upiši naziv kategorije' })
  @MaxLength(60, { message: 'Naziv kategorije može imati najviše 60 znakova' })
  name!: string;
}

export class UpdateMenuCategoryDto extends NewMenuCategoryDto {}

export class MenuCategoryOrderDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Sve aktivne kategorije, u novom redosledu',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  ids!: string[];
}

export class NewMenuItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ maxLength: 100, example: 'Domaća kafa' })
  @Trim()
  @IsString()
  @IsNotEmpty({ message: 'Upiši naziv artikla' })
  @MaxLength(100, { message: 'Naziv artikla može imati najviše 100 znakova' })
  name!: string;

  @ApiProperty({ minimum: 0, maximum: MAX_PRICE_RSD, example: 180 })
  @IsInt({ message: PRICE_MESSAGE })
  @Min(0, { message: PRICE_MESSAGE })
  @Max(MAX_PRICE_RSD, { message: PRICE_MESSAGE })
  priceRsd!: number;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 40 })
  @EmptyAs(null)
  @IsOptional()
  @IsString()
  @MaxLength(40, { message: 'Šifra može imati najviše 40 znakova' })
  sku?: string | null;

  @ApiPropertyOptional({ default: true })
  @IfSent()
  @IsBoolean()
  isAvailable?: boolean;

  @ApiPropertyOptional({ default: false })
  @IfSent()
  @IsBoolean()
  trackStock?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: MAX_STOCK,
    description: 'Obavezno kada je trackStock uključen',
  })
  @IsOptional()
  @IsInt({ message: STOCK_MESSAGE })
  @Min(0, { message: STOCK_MESSAGE })
  @Max(MAX_STOCK, { message: STOCK_MESSAGE })
  stockQuantity?: number | null;
}

/** Menjaju se samo poslata polja. */
export class UpdateMenuItemDto extends PartialType(NewMenuItemDto, {
  skipNullProperties: false,
}) {}

export class MenuItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  categoryId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'Cena u celim dinarima' })
  priceRsd!: number;

  @ApiProperty({ type: String, nullable: true })
  sku!: string | null;

  @ApiProperty({ description: 'Ručni prekidač, nezavisan od zaliha' })
  isAvailable!: boolean;

  @ApiProperty()
  trackStock!: boolean;

  @ApiProperty({ type: Number, nullable: true })
  stockQuantity!: number | null;
}

export class MenuCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  sortOrder!: number;

  @ApiProperty({ type: [MenuItemDto] })
  items!: MenuItemDto[];
}
