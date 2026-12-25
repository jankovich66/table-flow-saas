import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { NormalizeEmail, Trim } from '../../common/transforms';

/** Bcrypt zanemaruje sve posle 72. bajta. */
const MAX_PASSWORD_LENGTH = 72;

export class NewAccountDto {
  @ApiProperty({ maxLength: 80 })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ format: 'email' })
  @NormalizeEmail()
  @IsEmail({}, { message: 'Email adresa nije ispravna' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ format: 'password', minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8, { message: 'Lozinka mora imati najmanje 8 znakova' })
  @MaxLength(MAX_PASSWORD_LENGTH)
  password!: string;
}
