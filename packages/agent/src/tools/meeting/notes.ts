import type { AgentOperations, Scope } from '@eara/core';
import { z } from 'zod';
import { liveItem } from '../citable.ts';
import { AskerError, defineActionTool, defineReadTool } from '../definition.ts';
import type { ToolContext } from '../types/tool.ts';

// What someone in a live meeting wants done, and can't be done there. A note is kept as the
// asker's own change, so it is saved at once and nobody else can read it. Dropping one is a change
// too, so nothing is ever erased halfway.

const NoteChange = z.object({
  request: z.string(),
  /** Whether Eara can do it itself, in the asker's private chat. */
  canDo: z.boolean(),
});

const DropChange = z.object({ noteId: z.string(), request: z.string() });

export type MeetingNote = z.infer<typeof NoteChange> & { id: string };

export const noteForLaterTool = defineActionTool({
  name: 'note_for_later',
  description:
    "Notes something the asker wants done that you can't do in a meeting, so it isn't lost: they get it in a private message after the meeting. Use it for anything your other tools here can't do, and when they ask you to do or note something for after the call. Done at once, without asking.",
  input: z.object({
    request: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe(
        'What to do, complete enough to be understood on its own later: names, dates, what exactly.',
      ),
    canDo: z
      .boolean()
      .describe(
        'True when you can do it yourself after the meeting: book a meeting or read their calendar, open, comment on or close a GitHub issue, look something up, write a draft. False for anything else, like editing a file, calling someone or writing to a customer.',
      ),
  }),
  change: NoteChange,
  surfaces: ['voice'],
  approval: 'none',

  prepare: async (ctx, note) => ({
    description: ctx.wording.notes.note(note.request),
    change: note,
  }),

  run: async (ctx, { request, canDo }, key) => {
    const { notes: words } = ctx.wording;
    return {
      receipts: [liveItem(key, canDo ? words.willDo(request) : words.willRemind(request))],
    };
  },
});

export const listNotesTool = defineReadTool({
  name: 'list_notes',
  description:
    'What the asker had you note for after this meeting. Each has a ref, for `drop_note`.',
  input: z.object({}),
  surfaces: ['voice'],
  run: async (ctx) => {
    const { operations, ref } = roomOf(ctx);
    const notes = await notesIn(operations, ctx.scope, ref);
    return {
      receipts: notes.map(({ id, request }) => liveItem(id, request)),
      data: { notes: notes.length },
    };
  },
});

export const dropNoteTool = defineActionTool({
  name: 'drop_note',
  description:
    'Takes back one thing the asker had you note, when they no longer want it. Find it with `list_notes` first.',
  input: z.object({ ref: z.string().min(1).describe('The ref `list_notes` gave it, e.g. m2.') }),
  change: DropChange,
  surfaces: ['voice'],
  approval: 'none',

  prepare: async (ctx, { ref }) => {
    const { operations, ref: roomRef } = roomOf(ctx);
    const noted = await notesIn(operations, ctx.scope, roomRef);
    const note = noted.find(({ id }) => id === ctx.resolve(ref)?.id);
    if (note === undefined) return { refusal: ctx.wording.notes.missing };
    const { id: noteId, request } = note;
    return { description: ctx.wording.notes.drop(request), change: { noteId, request } };
  },

  run: async (ctx, { request }, key) => ({
    receipts: [liveItem(key, ctx.wording.notes.dropped(request))],
  }),
});

/** What this person had noted and didn't take back, oldest first. */
export async function notesIn(
  operations: Pick<AgentOperations, 'appliedIn'>,
  scope: Scope,
  refPrefix: string,
): Promise<MeetingNote[]> {
  const changes = await operations.appliedIn(scope, refPrefix, [
    noteForLaterTool.name,
    dropNoteTool.name,
  ]);
  const dropped = new Set(
    changes.flatMap(({ input }) => DropChange.safeParse(input).data?.noteId ?? []),
  );
  return changes.flatMap(({ id, input }) => {
    const note = NoteChange.safeParse(input).data;
    return note === undefined || dropped.has(id) ? [] : [{ id, ...note }];
  });
}

function roomOf({ room, wording }: ToolContext) {
  if (room === null) throw new AskerError('forbidden', wording.notes.missing);
  return room;
}
