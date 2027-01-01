import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';

export const checkAdminPassword = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ password: z.string().min(1).max(256) }))
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import('@tanstack/react-start/server');
    setResponseHeader('Cache-Control', 'no-store');
    const { verifyAdminPassword } = await import('./admin-password.server');
    return verifyAdminPassword(data.password);
  });
