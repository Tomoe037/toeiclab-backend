import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  registerDecorator,
  ValidationArguments,
  ValidateIf,
} from 'class-validator';

const TEXT_MAX_BYTES = 65_535;

function Trim(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}

function MaxColumnLength(
  max: number,
  unit: 'characters' | 'UTF-8 bytes' = 'characters',
): PropertyDecorator {
  return (target, key) => {
    registerDecorator({
      name: 'maxColumnLength',
      target: target.constructor,
      propertyName: String(key),
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string') {
            return true;
          }

          const length =
            unit === 'characters'
              ? [...value].length
              : Buffer.byteLength(value);
          return length <= max;
        },
        defaultMessage({ property }: ValidationArguments): string {
          return `${property} must be at most ${max} ${unit}`;
        },
      },
    });
  };
}

function VocabularyName(): PropertyDecorator {
  return applyDecorators(
    Trim(),
    IsString(),
    IsNotEmpty(),
    MaxColumnLength(200),
  );
}

class VocabularySetFieldsDto {
  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(120)
  declare topic?: string | null;
}

export class CreateVocabularySetDto extends VocabularySetFieldsDto {
  @VocabularyName()
  declare title: string;
}

export class UpdateVocabularySetDto extends VocabularySetFieldsDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @VocabularyName()
  declare title?: string;
}

class VocabularyWordFieldsDto {
  @Trim() @IsOptional() @IsString() @MaxColumnLength(200) declare ipa_us?:
    string | null;
  @Trim() @IsOptional() @IsString() @MaxColumnLength(200) declare ipa_uk?:
    string | null;
  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(4000)
  declare collocations?: string | null;
  @Trim() @IsOptional() @IsString() @MaxColumnLength(4000) declare synonyms?:
    string | null;
  @Trim() @IsOptional() @IsString() @MaxColumnLength(4000) declare antonyms?:
    string | null;
  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(4000)
  declare word_family?: string | null;
  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(4000)
  declare example_translation?: string | null;
  @Trim() @IsOptional() @IsString() @MaxColumnLength(4000) declare toeic_tip?:
    string | null;
  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(TEXT_MAX_BYTES, 'UTF-8 bytes')
  declare meaning?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(200)
  declare ipa?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(80)
  declare word_type?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxColumnLength(TEXT_MAX_BYTES, 'UTF-8 bytes')
  declare example?: string | null;
}

export class CreateVocabularyWordDto extends VocabularyWordFieldsDto {
  @VocabularyName()
  declare word: string;
}

export class UpdateVocabularyWordDto extends VocabularyWordFieldsDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @VocabularyName()
  declare word?: string;
}
