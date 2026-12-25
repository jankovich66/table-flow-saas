import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/transforms';
import { FixtureType, TableShape } from '../../generated/prisma/enums';
import {
  CANVAS,
  MAX_CAPACITY,
  MAX_TABLE_SIZE,
  MIN_FIXTURE_SIZE,
  MIN_TABLE_SIZE,
} from '../layout-geometry';

const MAX_TABLES = 100;
const MAX_FIXTURES = 50;
/**
 * Ugao pre rotacije može da bude van platna i kada je ceo element na njemu
 * (npr. dugačak zid okrenut uspravno); stvarne granice proverava raspored.
 */
const MIN_POSITION = -CANVAS.width;

export class CreateZoneDto {
  @ApiProperty({ maxLength: 60, example: 'Terasa' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;
}

export class LayoutTableInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Bez ID-a za nov sto' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ minimum: 1, maximum: 999 })
  @IsInt()
  @Min(1)
  @Max(999)
  tableNumber!: number;

  @ApiProperty({ minimum: 1, maximum: MAX_CAPACITY })
  @IsInt()
  @Min(1)
  @Max(MAX_CAPACITY)
  capacity!: number;

  @ApiProperty({ enum: TableShape, enumName: 'TableShape' })
  @IsEnum(TableShape)
  shape!: TableShape;

  @ApiProperty({ description: 'Gornji levi ugao na platnu 800x500' })
  @IsNumber()
  @Min(MIN_POSITION)
  @Max(CANVAS.width)
  x!: number;

  @ApiProperty()
  @IsNumber()
  @Min(MIN_POSITION)
  @Max(CANVAS.height)
  y!: number;

  @ApiProperty({ minimum: MIN_TABLE_SIZE, maximum: MAX_TABLE_SIZE })
  @IsNumber()
  @Min(MIN_TABLE_SIZE)
  @Max(MAX_TABLE_SIZE)
  width!: number;

  @ApiProperty({ minimum: MIN_TABLE_SIZE, maximum: MAX_TABLE_SIZE })
  @IsNumber()
  @Min(MIN_TABLE_SIZE)
  @Max(MAX_TABLE_SIZE)
  height!: number;

  @ApiProperty({ minimum: 0, maximum: 359 })
  @IsInt()
  @Min(0)
  @Max(359)
  rotation!: number;
}

export class LayoutFixtureInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Bez ID-a za nov' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ enum: FixtureType, enumName: 'FixtureType' })
  @IsEnum(FixtureType)
  type!: FixtureType;

  @ApiProperty({ maxLength: 30, description: 'Može da bude prazno' })
  @Trim()
  @IsString()
  @MaxLength(30)
  label!: string;

  @ApiProperty()
  @IsNumber()
  @Min(MIN_POSITION)
  @Max(CANVAS.width)
  x!: number;

  @ApiProperty()
  @IsNumber()
  @Min(MIN_POSITION)
  @Max(CANVAS.height)
  y!: number;

  @ApiProperty({ minimum: MIN_FIXTURE_SIZE, maximum: CANVAS.width })
  @IsNumber()
  @Min(MIN_FIXTURE_SIZE)
  @Max(CANVAS.width)
  width!: number;

  @ApiProperty({ minimum: MIN_FIXTURE_SIZE, maximum: CANVAS.width })
  @IsNumber()
  @Min(MIN_FIXTURE_SIZE)
  @Max(CANVAS.width)
  height!: number;

  @ApiProperty({ minimum: 0, maximum: 359 })
  @IsInt()
  @Min(0)
  @Max(359)
  rotation!: number;
}

export class SaveLayoutDto {
  @ApiProperty({ description: 'Verzija zone na kojoj su izmene napravljene' })
  @IsInt()
  version!: number;

  @ApiProperty({ type: [LayoutTableInputDto] })
  @IsArray()
  @ArrayMaxSize(MAX_TABLES)
  @ValidateNested({ each: true })
  @Type(() => LayoutTableInputDto)
  tables!: LayoutTableInputDto[];

  @ApiProperty({ type: [String], format: 'uuid' })
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  deletedIds!: string[];

  @ApiProperty({
    type: [LayoutFixtureInputDto],
    description: 'Svi elementi zone; izostavljeni se brišu',
  })
  @IsArray()
  @ArrayMaxSize(MAX_FIXTURES)
  @ValidateNested({ each: true })
  @Type(() => LayoutFixtureInputDto)
  fixtures!: LayoutFixtureInputDto[];
}

export class LayoutFixtureDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: FixtureType, enumName: 'FixtureType' })
  type!: FixtureType;

  @ApiProperty()
  label!: string;

  @ApiProperty()
  x!: number;

  @ApiProperty()
  y!: number;

  @ApiProperty()
  width!: number;

  @ApiProperty()
  height!: number;

  @ApiProperty()
  rotation!: number;
}

export class LayoutTableDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  tableNumber!: number;

  @ApiProperty()
  capacity!: number;

  @ApiProperty({ enum: TableShape, enumName: 'TableShape' })
  shape!: TableShape;

  @ApiProperty()
  x!: number;

  @ApiProperty()
  y!: number;

  @ApiProperty()
  width!: number;

  @ApiProperty()
  height!: number;

  @ApiProperty()
  rotation!: number;
}

export class LayoutZoneDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  layoutVersion!: number;

  @ApiProperty({ type: [LayoutTableDto] })
  tables!: LayoutTableDto[];

  @ApiProperty({ type: [LayoutFixtureDto] })
  fixtures!: LayoutFixtureDto[];
}
