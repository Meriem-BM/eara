import type { ResolveInput, ResolveOutput, Resolver } from '@eara/core';

/** Thrown inside the transaction to undo a save that had to guess. */
class Unanswered extends Error {}

/** Two are usual. More are for answers that change what the next records are compared with. */
const MAX_TRIES = 5;

/**
 * Runs a save that needs the model's answers, without calling the model inside the transaction.
 *
 * The first try guesses "new" wherever an answer is missing, and is undone. The model then
 * answers with nothing locked, and the save starts again. If the records changed in between,
 * the model is asked again. The last try keeps "new" where an answer is still missing, because an
 * extra record does less harm than a meeting that is never saved. `save` has to call `allAnswered`
 * at the end.
 */
export async function saveWithAnswers<T>(
  resolver: Resolver,
  save: (resolver: Resolver, allAnswered: () => void) => Promise<T>,
): Promise<T> {
  const answers = new Map<string, { input: ResolveInput; output: ResolveOutput }>();
  for (let attempt = 1; ; attempt += 1) {
    const missing = new Map<string, ResolveInput>();
    const answered: Resolver = {
      version: resolver.version,
      classify: async (input) => {
        const question = questionOf(input);
        const known = answers.get(question);
        if (known !== undefined) return withIdsOf(input, known);
        missing.set(question, input);
        return { result: 'new', reason: 'not asked yet' };
      },
    };
    try {
      return await save(answered, () => {
        if (missing.size > 0 && attempt < MAX_TRIES) throw new Unanswered();
      });
    } catch (error) {
      if (!(error instanceof Unanswered)) throw error;
    }
    for (const [question, input] of missing)
      answers.set(question, { input, output: await resolver.classify(input) });
  }
}

/** What an answer depends on. Ids are left out, because each try gives new ones. */
const questionOf = ({ candidate, existing }: ResolveInput): string =>
  JSON.stringify([
    candidate,
    existing.map(({ kind, content, validFrom, commitmentState }) => [
      kind,
      content,
      validFrom,
      commitmentState,
    ]),
  ]);

/** The same answer, with the ids the records have in this try. */
function withIdsOf(
  now: ResolveInput,
  { input, output }: { input: ResolveInput; output: ResolveOutput },
): ResolveOutput {
  if (output.result === 'new') return output;
  const current = new Map(
    input.existing.map((record, index) => [record.id, now.existing[index]?.id ?? record.id]),
  );
  const idNow = (id: string) => current.get(id) ?? id;
  return {
    ...output,
    targetId: idNow(output.targetId),
    ...(output.alsoReplaces === undefined ? {} : { alsoReplaces: output.alsoReplaces.map(idNow) }),
  };
}
