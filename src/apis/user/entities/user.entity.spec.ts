import { verify } from 'argon2';
import { instanceToPlain } from 'class-transformer';
import { getMetadataArgsStorage } from 'typeorm';

import { UserEntity } from './user.entity';

describe('UserEntity password', () => {
  it('hashes a new password before persisting', async () => {
    const user = Object.assign(new UserEntity(), { password: 'secret123' });
    await user.beforePersist();
    expect(await verify(user.password, 'secret123')).toBe(true);
  });

  it('is not loaded by default, so updating other fields cannot rehash it', () => {
    const column = getMetadataArgsStorage().columns.find(
      (c) => c.target === UserEntity && c.propertyName === 'password'
    );
    expect(column?.options.select).toBe(false);
  });

  it('is never serialized, including inside a list response', () => {
    const user = Object.assign(new UserEntity(), { password: '$argon2id$stored-hash' });
    const body = instanceToPlain({ data: [user] });
    expect(body.data[0]).not.toHaveProperty('password');
  });
});
