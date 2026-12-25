import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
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
import { TableShape } from '../../generated/prisma/enums';
import {
  CANVAS,
  MAX_CAPACITY,
  MAX_TABLE_SIZE,
  MIN_TABLE_SIZE,
} from '../layout-geometry';

const MAX_TABLES = 100;

export class CreateZoneDto {
  @ApiProperty({ maxLength: 60, example: 'Terasa' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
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
  @Min(0)
  @Max(CANVAS.width)
  x!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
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
}
