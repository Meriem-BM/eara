import { z } from 'zod';
import { writeBriefing } from '../../briefing/write.ts';
import type { BriefingHandlerDeps } from '../../common/types/briefing.ts';
import type { JobHandler } from '../../common/types/jobs.ts';

const Sent = z.object({ sent: z.literal(true) });

export function briefingHandler(deps: BriefingHandlerDeps): JobHandler<'briefing'> {
  return {
    run: async (job, progress) => {
      const { scope, chatId, localDate } = job.payload;
      if (!Sent.safeParse(job.state).success) {
        await deps.send(chatId, await writeBriefing(deps, scope, localDate));
        // Retrying the date update must not send a second briefing.
        await progress.save({ sent: true }, scope.workspaceId);
      }
      await deps.directory.markBriefed(scope.workspaceId, localDate);
    },
  };
}
