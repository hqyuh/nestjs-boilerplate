import { createHash } from 'node:crypto';

export const PASSWORD_RESET_TTL_MINUTES = 15;

export const passwordResetKeyByToken = (token: string) =>
  `reset-password:token:${createHash('sha256').update(token).digest('hex')}`;

export const passwordResetKeyByUser = (userId: string) => `reset-password:user:${userId}`;
