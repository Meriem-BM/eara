import { z } from 'zod';

/** Someone in a live call, as whoever brought Eara is asked about them. */
export const PersonHere = z.object({
  /** As they typed it, so it proves nothing. */
  name: z.string().min(1),
  /** They came under the name of whoever brought Eara. */
  isInviter: z.boolean(),
  /** Someone else here goes by the same name. */
  isTwice: z.boolean(),
});
export type PersonHere = z.infer<typeof PersonHere>;
