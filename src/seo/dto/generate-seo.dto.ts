import { IsString, IsNotEmpty, IsArray, ArrayMinSize } from 'class-validator';
import { Transform } from 'class-transformer';

export class GenerateSeoDto {
  @IsString()
  @IsNotEmpty({ message: 'product_name is required' })
  product_name: string;

  @IsString()
  @IsNotEmpty({ message: 'category is required' })
  category: string;

  /**
   * Keywords can be passed as an array or a comma-separated string.
   * Both formats are accepted for convenience.
   */
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(',').map((k: string) => k.trim()).filter(Boolean)
        : value,
  )
  @IsArray({ message: 'keywords must be an array or comma-separated string' })
  @ArrayMinSize(1, { message: 'at least one keyword is required' })
  @IsString({ each: true })
  keywords: string[];
}
