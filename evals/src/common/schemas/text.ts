import { z } from 'zod';

/** Text that must say something. */
export const Text = z.string().min(1);
