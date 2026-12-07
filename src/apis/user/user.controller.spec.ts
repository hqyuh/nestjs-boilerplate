import { ForbiddenException } from '@nestjs/common';
import { vi } from 'vitest';

import { UserController } from './user.controller';

describe('UserController update', () => {
  const userService = { updateUserById: vi.fn() };
  const controller = new UserController(userService as never);
  const as = (role: string) => ({ id: 'user-id', role }) as never;

  afterEach(() => vi.clearAllMocks());

  it.each(['admin-role-id', null])('forbids a regular user from setting roleId to %s', (roleId) => {
    expect(() => controller.update(as('User'), 'user-id', { roleId })).toThrow(ForbiddenException);
    expect(userService.updateUserById).not.toHaveBeenCalled();
  });

  it('lets a regular user update other fields', () => {
    controller.update(as('User'), 'user-id', { firstName: 'New' });
    expect(userService.updateUserById).toHaveBeenCalledWith('user-id', { firstName: 'New' });
  });

  it('lets an admin change a role', () => {
    controller.update(as('Admin'), 'other-id', { roleId: 'role-id' });
    expect(userService.updateUserById).toHaveBeenCalledWith('other-id', { roleId: 'role-id' });
  });
});
