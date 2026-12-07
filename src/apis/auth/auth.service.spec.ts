import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Response } from 'express';
import { I18nService } from 'nestjs-i18n';
import { type Mocked, vi } from 'vitest';
import { RoleEnum } from '@/apis/roles/roles.enum';
import { AccessControlLists, Token } from '@/common/enums/auth.enum';
import { OAuthProvider } from '@/common/enums/oauth-provider.enum';
import { ICacheService } from '@/module/cache/cache.interface';
import { IJwtService } from '@/module/jwt/jwt.interface';
import { IMailService } from '@/module/mail/mail.interface';
import { UserEntity } from '../user/entities/user.entity';
import { IUserService } from '../user/interface/user.interface';
import { AuthService } from './auth.service';
import { AuthTokens, ChangePasswordDto, LoginDTO, OauthProfileDto, RegisterDTO } from './dto/auth.dto';
import { OAuthAccountEntity } from './entities/oauth-account.entity';
import { UserSessionEntity } from './entities/user-session.entity';
import { FacebookTokenVerifier } from './facebook-token.verifier';
import { GoogleTokenVerifier } from './google-token.verifier';

vi.mock('argon2', () => ({
  verify: vi.fn(),
}));

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  return {
    ...actual,
    randomUUID: vi.fn(),
  };
});

vi.mock('@/common/logger/logger', () => ({
  logger: {
    write: vi.fn(),
    getMessage: vi.fn(() => 'mocked-message'),
    writeWithError: vi.fn(),
    writeWithParameter: vi.fn(),
  },
  MsgIds: {
    M005001: 'M005-001',
    M005002: 'M005-002',
  },
}));

import { randomUUID } from 'node:crypto';
import { verify } from 'argon2';

const APP_CONFIG = {
  jwt: {
    secret: 'test-secret',
    expirationTime: 3600,
    refreshTime: 86400,
  },
  cookie: {
    sameSite: 'lax',
    maxAge: 86400000,
  },
};

const buildMockResponse = () => {
  const res = {
    cookie: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response;
};

describe('AuthService', () => {
  let service: AuthService;
  let jwtService: Mocked<IJwtService>;
  let configService: Mocked<ConfigService>;
  let cacheService: Mocked<ICacheService>;
  let userService: Mocked<IUserService>;
  let oauthAccountRepo: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    manager: { update: ReturnType<typeof vi.fn> };
  };
  let userSessionRepo: {
    save: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let googleTokenVerifier: Mocked<Pick<GoogleTokenVerifier, 'verify'>>;
  let facebookTokenVerifier: Mocked<Pick<FacebookTokenVerifier, 'verify'>>;
  let i18n: Mocked<I18nService>;
  let mailService: Mocked<IMailService>;

  beforeEach(async () => {
    jwtService = {
      sign: vi.fn(),
      verify: vi.fn(),
    } as unknown as Mocked<IJwtService>;

    configService = {
      getOrThrow: vi.fn(),
    } as unknown as Mocked<ConfigService>;

    cacheService = {
      set: vi.fn(),
      setMany: vi.fn().mockResolvedValue(true),
      get: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue(true),
    } as unknown as Mocked<ICacheService>;

    userService = {
      validateUserByEmailPassword: vi.fn(),
      validateUserById: vi.fn(),
      createUser: vi.fn(),
      getAllUserPaginated: vi.fn(),
      getOneUserById: vi.fn(),
      removeUserById: vi.fn(),
      updateUserById: vi.fn(),
      getOne: vi.fn(),
      getUserWithCredentials: vi.fn(),
      create: vi.fn(),
    } as unknown as Mocked<IUserService>;

    mailService = { send: vi.fn().mockResolvedValue(undefined) };

    i18n = {
      t: vi.fn().mockImplementation((key: string) => Promise.resolve(key)),
    } as unknown as Mocked<I18nService>;

    oauthAccountRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      manager: { update: vi.fn().mockResolvedValue({ affected: 1 }) },
    };
    userSessionRepo = {
      save: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
      find: vi.fn().mockResolvedValue([]),
      findOne: vi.fn().mockResolvedValue(null),
    };
    googleTokenVerifier = {
      verify: vi.fn(),
    };
    facebookTokenVerifier = {
      verify: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: IJwtService, useValue: jwtService },
        { provide: ConfigService, useValue: configService },
        { provide: ICacheService, useValue: cacheService },
        { provide: IUserService, useValue: userService },
        { provide: getRepositoryToken(OAuthAccountEntity), useValue: oauthAccountRepo },
        { provide: getRepositoryToken(UserSessionEntity), useValue: userSessionRepo },
        { provide: GoogleTokenVerifier, useValue: googleTokenVerifier },
        { provide: FacebookTokenVerifier, useValue: facebookTokenVerifier },
        { provide: I18nService, useValue: i18n },
        { provide: IMailService, useValue: mailService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);

    vi.mocked(randomUUID)
      .mockReturnValueOnce('access-jti' as ReturnType<typeof randomUUID>)
      .mockReturnValueOnce('refresh-jti' as ReturnType<typeof randomUUID>);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('login', () => {
    const loginDto: LoginDTO = { email: 'user@example.com', password: 'password123' };
    const mockUser = {
      id: 'user-id',
      email: loginDto.email,
      firstName: 'John',
      lastName: 'Doe',
      role: { name: 'user' },
    };

    it('logs in successfully and stores tokens to whitelist', async () => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      userService.validateUserByEmailPassword.mockResolvedValue(mockUser as never);
      jwtService.sign.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');

      const response = buildMockResponse();
      const result = await service.login(loginDto, response);

      expect(userService.validateUserByEmailPassword).toHaveBeenCalledWith(loginDto.email, loginDto.password);
      expect(jwtService.sign).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          id: 'user-id',
          email: loginDto.email,
          firstName: 'John',
          lastName: 'Doe',
          role: 'user',
        }),
        { expiresIn: APP_CONFIG.jwt.expirationTime, jwtid: 'access-jti' }
      );
      expect(jwtService.sign).toHaveBeenNthCalledWith(2, expect.any(Object), {
        expiresIn: APP_CONFIG.jwt.refreshTime,
        jwtid: 'refresh-jti',
      });
      expect(cacheService.setMany).toHaveBeenCalledWith([
        {
          key: `${AccessControlLists.WHITE}:${Token.ACCESS}:access-jti`,
          value: 'access-token',
          ttl: APP_CONFIG.jwt.expirationTime * 1000,
        },
        {
          key: `${AccessControlLists.WHITE}:${Token.REFRESH}:refresh-jti`,
          value: 'refresh-token',
          ttl: APP_CONFIG.jwt.refreshTime * 1000,
        },
      ]);
      expect(response.cookie).toHaveBeenCalledWith(Token.REFRESH, 'refresh-token', {
        httpOnly: true,
        sameSite: APP_CONFIG.cookie.sameSite,
        maxAge: APP_CONFIG.cookie.maxAge,
      });
      expect(result.data).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token' });
      expect(result.messages).toBe('auth.login_success');
    });

    it('persists a device session on login', async () => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      userService.validateUserByEmailPassword.mockResolvedValue(mockUser as never);
      jwtService.sign.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');

      await service.login(loginDto, buildMockResponse(), 'iPhone');

      expect(userSessionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-id',
          accessJti: 'access-jti',
          refreshJti: 'refresh-jti',
          deviceName: 'iPhone',
        })
      );
    });

    it('creates a separate session when the same user logs in on another device', async () => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      userService.validateUserByEmailPassword.mockResolvedValue(mockUser as never);
      jwtService.sign
        .mockResolvedValueOnce('iphone-access')
        .mockResolvedValueOnce('iphone-refresh')
        .mockResolvedValueOnce('mac-access')
        .mockResolvedValueOnce('mac-refresh');
      vi.mocked(randomUUID)
        .mockReset()
        .mockReturnValueOnce('iphone-access-jti' as ReturnType<typeof randomUUID>)
        .mockReturnValueOnce('iphone-refresh-jti' as ReturnType<typeof randomUUID>)
        .mockReturnValueOnce('mac-access-jti' as ReturnType<typeof randomUUID>)
        .mockReturnValueOnce('mac-refresh-jti' as ReturnType<typeof randomUUID>);

      const iphone = await service.login(loginDto, buildMockResponse(), 'iPhone');
      const mac = await service.login(loginDto, buildMockResponse(), 'MacBook');

      expect(iphone.data.accessToken).toBe('iphone-access');
      expect(mac.data.accessToken).toBe('mac-access');
      expect(iphone.data.accessToken).not.toBe(mac.data.accessToken);
      expect(userSessionRepo.save).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: 'user-id',
          deviceName: 'iPhone',
          refreshJti: 'iphone-refresh-jti',
        })
      );
      expect(userSessionRepo.save).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          userId: 'user-id',
          deviceName: 'MacBook',
          refreshJti: 'mac-refresh-jti',
        })
      );
    });
  });

  describe('register', () => {
    const registerDto: RegisterDTO = {
      email: 'new-user@example.com',
      password: 'password',
      firstName: 'Jane',
      lastName: 'Doe',
    };

    it('throws ConflictException when user already exists', async () => {
      userService.getOne.mockResolvedValue({ id: 'existing-id' } as never);

      await expect(service.register(registerDto)).rejects.toBeInstanceOf(ConflictException);
      expect(userService.create).not.toHaveBeenCalled();
    });

    it('creates the user and returns success response', async () => {
      userService.getOne.mockResolvedValue(null);
      userService.create.mockResolvedValue({ id: 'new-id' } as never);

      const result = await service.register(registerDto);

      expect(userService.create).toHaveBeenCalledWith({
        email: registerDto.email,
        password: registerDto.password,
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
        role: { name: RoleEnum.USER },
      });
      expect(result.data).toEqual({ success: true });
      expect(result.messages).toBe('auth.register_success');
    });
  });

  describe('soft-deleted accounts', () => {
    const deleted = { id: 'user-id', email: 'gone@example.com', deletedAt: new Date() };
    const profile = { providerAccountId: 'google-id', email: deleted.email };

    beforeEach(() => {
      configService.getOrThrow.mockReturnValue(APP_CONFIG);
      userService.getOne.mockResolvedValue(deleted as never);
    });

    it('answers register with a conflict', async () => {
      await expect(
        service.register({ email: deleted.email, password: 'password1', firstName: 'Go', lastName: 'Ne' })
      ).rejects.toBeInstanceOf(ConflictException);
      expect(userService.getOne).toHaveBeenCalledWith({ where: { email: deleted.email }, withDeleted: true });
      expect(userService.create).not.toHaveBeenCalled();
    });

    it.each([null, { user: null }])('refuses social login (linked account: %s)', async (linked) => {
      oauthAccountRepo.findOne.mockResolvedValue(linked);

      await expect(service.loginWithGoogle(profile, buildMockResponse())).rejects.toBeInstanceOf(UnauthorizedException);
      expect(userService.create).not.toHaveBeenCalled();
      expect(oauthAccountRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('loginWithGoogle', () => {
    const profile: OauthProfileDto = {
      providerAccountId: 'google-sub',
      email: 'google-user@example.com',
      firstName: 'Gia',
      lastName: 'User',
      avatarUrl: 'https://lh3.googleusercontent.com/a/google-avatar',
    };
    const googleUser = {
      id: 'google-user-id',
      email: profile.email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      avatarUrl: null as string | null,
      role: { name: RoleEnum.USER },
    };

    beforeEach(() => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      jwtService.sign.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');
    });

    it('issues tokens for an existing Google account', async () => {
      oauthAccountRepo.findOne.mockResolvedValue({ user: googleUser });

      const result = await service.loginWithGoogle(profile, buildMockResponse());

      expect(userService.create).not.toHaveBeenCalled();
      expect(oauthAccountRepo.save).not.toHaveBeenCalled();
      expect(oauthAccountRepo.manager.update).toHaveBeenCalledWith(
        UserEntity,
        { id: googleUser.id },
        { avatarUrl: profile.avatarUrl }
      );
      expect(result.data).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    });

    it('links Google to an existing email user', async () => {
      oauthAccountRepo.findOne.mockResolvedValue(null);
      userService.getOne.mockResolvedValue(googleUser as never);
      oauthAccountRepo.save.mockResolvedValue({});

      await service.loginWithGoogle(profile, buildMockResponse());

      expect(userService.create).not.toHaveBeenCalled();
      expect(oauthAccountRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: googleUser.id,
          providerAccountId: profile.providerAccountId,
        })
      );
    });

    it('creates a user without password for a new Google account', async () => {
      oauthAccountRepo.findOne.mockResolvedValue(null);
      userService.getOne.mockResolvedValue(null);
      userService.create.mockResolvedValue(googleUser as never);
      oauthAccountRepo.save.mockResolvedValue({});

      await service.loginWithGoogle(profile, buildMockResponse());

      expect(userService.create).toHaveBeenCalledWith({
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        avatarUrl: profile.avatarUrl,
        password: null,
        role: { name: RoleEnum.USER },
      });
    });
  });

  describe('loginWithGoogleIdToken', () => {
    it('rejects an invalid id token', async () => {
      googleTokenVerifier.verify.mockRejectedValue(new UnauthorizedException('Invalid Google token'));

      await expect(service.loginWithGoogleIdToken('not-a-jwt', buildMockResponse())).rejects.toBeInstanceOf(
        UnauthorizedException
      );
    });

    it('issues tokens after a valid id token is verified', async () => {
      const verifiedProfile: OauthProfileDto = {
        providerAccountId: 'google-sub',
        email: 'google-user@example.com',
        firstName: 'Gia',
        lastName: 'User',
      };
      googleTokenVerifier.verify.mockResolvedValue(verifiedProfile);
      oauthAccountRepo.findOne.mockResolvedValue({
        user: {
          id: 'google-user-id',
          email: verifiedProfile.email,
          firstName: verifiedProfile.firstName,
          lastName: verifiedProfile.lastName,
          role: { name: RoleEnum.USER },
        },
      });
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      jwtService.sign.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');

      const result = await service.loginWithGoogleIdToken('valid-id-token', buildMockResponse());

      expect(googleTokenVerifier.verify).toHaveBeenCalledWith('valid-id-token');
      expect(result.data).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    });
  });

  describe('loginWithFacebook', () => {
    const profile: OauthProfileDto = {
      providerAccountId: 'facebook-id',
      email: 'facebook-user@example.com',
      firstName: 'Fb',
      lastName: 'User',
      avatarUrl: 'https://platform-lookaside.fbsbx.com/platform/profilepic/?asid=facebook-id',
    };
    const facebookUser = {
      id: 'facebook-user-id',
      email: profile.email,
      firstName: profile.firstName,
      lastName: profile.lastName,
      avatarUrl: null as string | null,
      role: { name: RoleEnum.USER },
    };

    beforeEach(() => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      jwtService.sign.mockResolvedValueOnce('access-token').mockResolvedValueOnce('refresh-token');
    });

    it('issues tokens for an existing Facebook account', async () => {
      oauthAccountRepo.findOne.mockResolvedValue({ user: facebookUser });

      const result = await service.loginWithFacebook(profile, buildMockResponse());

      expect(userService.create).not.toHaveBeenCalled();
      expect(oauthAccountRepo.save).not.toHaveBeenCalled();
      expect(oauthAccountRepo.manager.update).toHaveBeenCalledWith(
        UserEntity,
        { id: facebookUser.id },
        { avatarUrl: profile.avatarUrl }
      );
      expect(result.data).toEqual({ accessToken: 'access-token', refreshToken: 'refresh-token' });
    });

    it('links Facebook to an existing email user', async () => {
      oauthAccountRepo.findOne.mockResolvedValue(null);
      userService.getOne.mockResolvedValue(facebookUser as never);
      oauthAccountRepo.save.mockResolvedValue({});

      await service.loginWithFacebook(profile, buildMockResponse());

      expect(userService.create).not.toHaveBeenCalled();
      expect(oauthAccountRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: facebookUser.id,
          providerAccountId: profile.providerAccountId,
          provider: OAuthProvider.FACEBOOK,
        })
      );
    });

    it('creates a user without password for a new Facebook account', async () => {
      oauthAccountRepo.findOne.mockResolvedValue(null);
      userService.getOne.mockResolvedValue(null);
      userService.create.mockResolvedValue(facebookUser as never);
      oauthAccountRepo.save.mockResolvedValue({});

      await service.loginWithFacebook(profile, buildMockResponse());

      expect(userService.create).toHaveBeenCalledWith({
        email: profile.email,
        firstName: profile.firstName,
        lastName: profile.lastName,
        avatarUrl: profile.avatarUrl,
        password: null,
        role: { name: RoleEnum.USER },
      });
    });
  });

  describe('loginWithFacebookAccessToken', () => {
    it('rejects an invalid access token', async () => {
      facebookTokenVerifier.verify.mockRejectedValue(new UnauthorizedException('Invalid Facebook token'));

      await expect(service.loginWithFacebookAccessToken('not-a-token', buildMockResponse())).rejects.toBeInstanceOf(
        UnauthorizedException
      );
    });
  });

  describe('refreshToken', () => {
    const tokens: AuthTokens = { accessToken: 'old-access', refreshToken: 'old-refresh' };
    const mockUser = {
      id: 'user-id',
      email: 'user@example.com',
      firstName: 'John',
      lastName: 'Doe',
      role: { name: 'admin' },
    };

    beforeEach(() => {
      configService.getOrThrow.mockImplementation((key: string) => {
        if (key === 'app') return APP_CONFIG;
        if (key === 'app.jwt') return APP_CONFIG.jwt;
        return undefined;
      });
      jwtService.verify.mockImplementation(async (token) => {
        if (token !== tokens.refreshToken) throw new Error('jwt expired');
        return { id: 'user-id', jti: 'old-refresh-jti' } as never;
      });
      userService.getOne.mockResolvedValue(mockUser as never);
      userSessionRepo.findOne.mockResolvedValue({ accessJti: 'old-access-jti' });
    });

    it('throws UnauthorizedException when cached refresh token is missing', async () => {
      cacheService.get.mockResolvedValue(null);

      await expect(service.refreshToken(tokens, buildMockResponse())).rejects.toBeInstanceOf(UnauthorizedException);
      expect(cacheService.deleteMany).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException when cached refresh token does not match', async () => {
      cacheService.get.mockResolvedValue('different-refresh');

      await expect(service.refreshToken(tokens, buildMockResponse())).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('signs each token with its own type', async () => {
      cacheService.get.mockResolvedValue(tokens.refreshToken);

      await service.refreshToken(tokens, buildMockResponse());

      expect(jwtService.sign.mock.calls.map(([payload]) => payload.tokenType)).toEqual([Token.ACCESS, Token.REFRESH]);
    });

    it('rotates tokens and returns success response on valid refresh', async () => {
      cacheService.get.mockResolvedValue(tokens.refreshToken);
      jwtService.sign.mockResolvedValueOnce('new-access').mockResolvedValueOnce('new-refresh');

      const response = buildMockResponse();
      const result = await service.refreshToken(tokens, response);

      expect(cacheService.deleteMany).toHaveBeenCalledWith([
        `${AccessControlLists.WHITE}:${Token.ACCESS}:old-access-jti`,
        `${AccessControlLists.WHITE}:${Token.REFRESH}:old-refresh-jti`,
      ]);
      expect(response.cookie).toHaveBeenCalledWith(Token.REFRESH, 'new-refresh', {
        httpOnly: true,
        sameSite: APP_CONFIG.cookie.sameSite,
        maxAge: APP_CONFIG.cookie.maxAge,
      });
      expect(cacheService.setMany).toHaveBeenCalledWith([
        {
          key: `${AccessControlLists.WHITE}:${Token.ACCESS}:access-jti`,
          value: 'new-access',
          ttl: APP_CONFIG.jwt.expirationTime * 1000,
        },
        {
          key: `${AccessControlLists.WHITE}:${Token.REFRESH}:refresh-jti`,
          value: 'new-refresh',
          ttl: APP_CONFIG.jwt.refreshTime * 1000,
        },
      ]);
      expect(result.data).toEqual({ accessToken: 'new-access', refreshToken: 'new-refresh' });
      expect(result.messages).toBe('auth.refresh_token_success');
      expect(userSessionRepo.update).toHaveBeenCalledWith(
        { refreshJti: 'old-refresh-jti', revokedAt: expect.anything() },
        expect.objectContaining({
          accessJti: 'access-jti',
          refreshJti: 'refresh-jti',
        })
      );
    });
  });

  describe('logout', () => {
    const tokens: AuthTokens = { accessToken: 'access', refreshToken: 'refresh' };

    it('throws UnauthorizedException when access payload is invalid', async () => {
      jwtService.verify.mockResolvedValueOnce(null as never).mockResolvedValueOnce({ jti: 'refresh-jti' } as never);

      await expect(service.logout(tokens)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(cacheService.deleteMany).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedException when refresh payload is invalid', async () => {
      jwtService.verify.mockResolvedValueOnce({ jti: 'access-jti' } as never).mockResolvedValueOnce(null as never);

      await expect(service.logout(tokens)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('moves tokens from whitelist to blacklist on success', async () => {
      jwtService.verify
        .mockResolvedValueOnce({ jti: 'access-jti' } as never)
        .mockResolvedValueOnce({ jti: 'refresh-jti' } as never);

      const result = await service.logout(tokens);

      expect(cacheService.deleteMany).toHaveBeenCalledWith([
        `${AccessControlLists.WHITE}:${Token.ACCESS}:access-jti`,
        `${AccessControlLists.WHITE}:${Token.REFRESH}:refresh-jti`,
      ]);
      const blacklistTtl = 7 * 24 * 60 * 60 * 1000;
      expect(cacheService.setMany).toHaveBeenCalledWith([
        {
          key: `${AccessControlLists.BLACK}:${Token.ACCESS}:access-jti`,
          value: tokens.accessToken,
          ttl: blacklistTtl,
        },
        {
          key: `${AccessControlLists.BLACK}:${Token.REFRESH}:refresh-jti`,
          value: tokens.refreshToken,
          ttl: blacklistTtl,
        },
      ]);
      expect(result.data).toEqual({ success: true });
      expect(result.messages).toBe('auth.logout_success');
      expect(userSessionRepo.update).toHaveBeenCalledWith(
        { refreshJti: 'refresh-jti', revokedAt: expect.anything() },
        { revokedAt: expect.any(Date) }
      );
    });
  });

  describe('forgot and reset password', () => {
    const user = { id: 'user-id', email: 'user@example.com' };

    beforeEach(() => {
      configService.getOrThrow.mockReturnValue('http://localhost/reset-password');
    });

    it('answers the same way and sends nothing for an unknown email', async () => {
      userService.getOne.mockResolvedValue(null);

      const result = await service.forgotPassword({ email: 'nobody@example.com' });

      expect(result.data).toEqual({ success: true });
      expect(cacheService.set).not.toHaveBeenCalled();
      expect(mailService.send).not.toHaveBeenCalled();
    });

    it('stores only a hash of the token and mails the link', async () => {
      userService.getOne.mockResolvedValue(user as never);

      await service.forgotPassword({ email: user.email });
      await vi.waitFor(() => expect(mailService.send).toHaveBeenCalled());

      const [, options] = i18n.t.mock.calls.find(([key]) => key === 'auth.reset_password_mail_text') as any;
      const token = new URL(options.args.url).searchParams.get('token');
      expect(token).toHaveLength(64);
      expect(JSON.stringify(cacheService.set.mock.calls)).not.toContain(token);
    });

    it('rejects an unknown token', async () => {
      cacheService.get.mockResolvedValue(undefined as never);

      await expect(service.resetPassword({ token: 'nope', newPassword: 'password2' })).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(userService.updateUserById).not.toHaveBeenCalled();
    });

    it('rejects a token another request has just used', async () => {
      cacheService.get.mockResolvedValue(user.id);
      cacheService.delete.mockResolvedValue(false);

      await expect(service.resetPassword({ token: 'used', newPassword: 'password2' })).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(userService.updateUserById).not.toHaveBeenCalled();
    });

    it('sets the new password and revokes every session', async () => {
      cacheService.get.mockResolvedValue(user.id);
      cacheService.delete.mockResolvedValue(true);

      await service.resetPassword({ token: 'valid', newPassword: 'password2' });

      expect(userService.updateUserById).toHaveBeenCalledWith(user.id, { password: 'password2' });
      expect(userSessionRepo.find).toHaveBeenCalledWith({ where: { userId: user.id, revokedAt: expect.anything() } });
    });
  });

  describe('changePassword', () => {
    const dto: ChangePasswordDto = {
      currentPassword: 'password1',
      newPassword: 'password2',
    };
    const user = {
      id: 'user-id',
      email: 'user@example.com',
      password: 'hashed-password',
    };

    beforeEach(() => {
      userService.getUserWithCredentials.mockResolvedValue(user as never);
      vi.mocked(verify).mockResolvedValue(true as never);
      userService.updateUserById.mockResolvedValue(user as never);
    });

    it('rejects an incorrect current password', async () => {
      vi.mocked(verify).mockResolvedValue(false as never);

      await expect(service.changePassword(user.id, 'access-jti', dto)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(userService.updateUserById).not.toHaveBeenCalled();
      expect(userSessionRepo.find).not.toHaveBeenCalled();
    });

    it('updates the password and keeps other device sessions', async () => {
      const result = await service.changePassword(user.id, 'access-jti', dto);

      expect(userService.updateUserById).toHaveBeenCalledWith(user.id, { password: dto.newPassword });
      expect(userSessionRepo.find).not.toHaveBeenCalled();
      expect(result.data).toEqual({ success: true });
      expect(result.messages).toBe('auth.change_password_success');
    });

    it('revokes every other session when logoutAll is true', async () => {
      userSessionRepo.find.mockResolvedValue([{ accessJti: 'other-access-jti', refreshJti: 'other-refresh-jti' }]);

      await service.changePassword(user.id, 'access-jti', { ...dto, logoutAll: true });

      expect(userService.updateUserById).toHaveBeenCalledWith(user.id, { password: dto.newPassword });
      expect(userSessionRepo.update).toHaveBeenCalledWith(expect.objectContaining({ userId: user.id }), {
        revokedAt: expect.any(Date),
      });
      expect(cacheService.deleteMany).toHaveBeenCalledWith([
        `${AccessControlLists.WHITE}:${Token.ACCESS}:other-access-jti`,
        `${AccessControlLists.WHITE}:${Token.REFRESH}:other-refresh-jti`,
      ]);
      expect(cacheService.setMany).toHaveBeenCalledWith([
        expect.objectContaining({
          key: `${AccessControlLists.BLACK}:${Token.ACCESS}:other-access-jti`,
        }),
        expect.objectContaining({
          key: `${AccessControlLists.BLACK}:${Token.REFRESH}:other-refresh-jti`,
        }),
      ]);
    });
  });
});
