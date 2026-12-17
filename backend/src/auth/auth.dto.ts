import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsIn, IsString, Length, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { MIN_PASSWORD_LENGTH } from './secrets.js';

// @ValidateIf instead of @IsOptional, so an explicit null is rejected rather than skipped.
const optional = () => ValidateIf((_, v) => v !== undefined);

export class RegisterDto {
  @ApiProperty({ example: 'Thandi Demo' }) @IsString() @Length(1, 60) displayName: string;
  @ApiProperty({ example: 'thandi@example.com' }) @IsEmail() @MaxLength(254) email: string;
  @ApiProperty() @IsString() @MinLength(MIN_PASSWORD_LENGTH) @MaxLength(200) password: string;
}

export class VerifyOtpDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email: string;
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/, { message: 'code must be 6 digits' }) code: string;
  @ApiProperty({ required: false }) @optional() @IsString() @MaxLength(60) deviceName?: string;
}

export class EmailDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email: string;
}

export class ResendOtpDto extends EmailDto {
  @ApiProperty({ required: false, enum: ['VERIFY_EMAIL', 'RESET_PASSWORD'] })
  @optional()
  @IsIn(['VERIFY_EMAIL', 'RESET_PASSWORD'])
  purpose?: 'VERIFY_EMAIL' | 'RESET_PASSWORD';
}

export class LoginDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email: string;
  @ApiProperty() @IsString() @MaxLength(200) password: string;
  @ApiProperty({ required: false, example: 'Pixel 8' }) @optional() @IsString() @MaxLength(60) deviceName?: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() @MaxLength(200) refreshToken: string;
}

export class ResetPasswordDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email: string;
  @ApiProperty() @Matches(/^\d{6}$/, { message: 'code must be 6 digits' }) code: string;
  @ApiProperty() @IsString() @MinLength(MIN_PASSWORD_LENGTH) @MaxLength(200) newPassword: string;
}
