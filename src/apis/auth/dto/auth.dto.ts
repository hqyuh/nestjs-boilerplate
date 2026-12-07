import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, MaxLength, MinLength } from 'class-validator';
import { IsEmail, IsNotEmpty, IsString } from '@/common/decorator/validation.decorator';

export class LoginDTO {
  /** Email */
  @ApiProperty({ description: 'Email' })
  @IsString()
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  /** Password */
  @ApiProperty({ description: 'Password' })
  @IsString()
  @IsNotEmpty()
  password!: string;
}

export class RegisterDTO {
  /** Email */
  @ApiProperty({ description: 'Email' })
  @IsNotEmpty()
  @IsString()
  @MinLength(10)
  @MaxLength(50)
  @IsEmail()
  email: string;

  /** Password */
  @ApiProperty({ description: 'Password' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(50)
  // @IsStrongPassword()
  password: string;

  /** Firt Name */
  @ApiProperty({ description: 'Firt Name' })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  firstName: string;

  /** Last Name */
  @ApiProperty({ description: 'Last Name' })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  lastName: string;
}

export class GoogleIdTokenDto {
  @ApiProperty({ description: 'Google ID token from the mobile Google Sign-In SDK' })
  @IsString()
  @IsNotEmpty()
  idToken: string;
}

export class FacebookAccessTokenDto {
  @ApiProperty({ description: 'Facebook access token from the mobile Facebook Login SDK' })
  @IsString()
  @IsNotEmpty()
  accessToken: string;
}

export class OauthProfileDto {
  providerAccountId: string;
  email: string;
  firstName?: string;
  lastName?: string;
  avatarUrl?: string;
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
}

export class ChangePasswordDto {
  @ApiProperty({ description: 'Current password' })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({ description: 'New password' })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(50)
  newPassword: string;

  @ApiProperty({ description: 'Revoke sessions on other devices', required: false, default: false })
  @IsOptional()
  @IsBoolean()
  logoutAll?: boolean;
}

export class ForgotPasswordDto {
  @ApiProperty({ description: 'Email' })
  @IsString()
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token from the reset password mail' })
  @IsString()
  @IsNotEmpty()
  token: string;

  @ApiProperty({ description: 'New password' })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(50)
  newPassword: string;
}

export class AuthTokens {
  @ApiProperty({ description: 'Access Token' })
  @IsString()
  @IsNotEmpty()
  accessToken: string;

  @ApiProperty({ description: 'Refresh Token' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
