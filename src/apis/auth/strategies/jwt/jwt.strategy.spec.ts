import { UnauthorizedException } from '@nestjs/common';
import { vi } from 'vitest';
import { Token } from '@/common/enums/auth.enum';

import { JwtStrategy } from './jwt.strategy';
import { RefreshJwtStrategy } from './refresh-jwt.strategy';

describe('JWT strategies token type', () => {
  const request = () => ({ headers: {}, cookies: {} }) as never;
  const cache = { get: vi.fn() } as never;
  const users = { validateUserById: vi.fn() } as never;
  const payload = (tokenType?: string) => ({ id: 'user-id', jti: 'jti', tokenType }) as never;

  beforeAll(() => vi.stubEnv('JWT_SECRET', 'test-only-secret'));
  afterAll(() => vi.unstubAllEnvs());

  it.each([Token.REFRESH, undefined])('rejects a %s token as an access token', async (type) => {
    const strategy = new JwtStrategy(users, cache);
    await expect(strategy.validate(request(), payload(type))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts an access token', async () => {
    const strategy = new JwtStrategy(users, cache);
    await expect(strategy.validate(request(), payload(Token.ACCESS))).resolves.toMatchObject({ id: 'user-id' });
  });

  it('only accepts a refresh token for refreshing', async () => {
    const strategy = new RefreshJwtStrategy(cache);
    await expect(strategy.validate(request(), payload(Token.ACCESS))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(strategy.validate(request(), payload(Token.REFRESH))).resolves.toMatchObject({ id: 'user-id' });
  });
});
