/** Up to the end of the first sentence, or a comma once four words came before the last one. */
const FIRST_PIECE = /^(.*?(?:[.!?]|[,;:](?<=(?:\S+\s+){4}\S*[,;:])))\s+(.*)$/s;
const SENTENCE = /^(.*?[.!?])\s+(.*)$/s;

/**
 * Cuts an answer into pieces to say while it is still being written. The first can be part of a
 * sentence, so Eara starts sooner. The rest are whole sentences, which sound more natural.
 */
export function createPieceSplitter(onPiece: (piece: string) => void) {
  let pending = '';
  let isFirst = true;

  return {
    push: (text: string) => {
      pending += text;
      for (;;) {
        const match = pending.match(isFirst ? FIRST_PIECE : SENTENCE);
        if (match?.[1] === undefined) return;
        onPiece(match[1].trim());
        isFirst = false;
        pending = match[2] ?? '';
      }
    },

    end: () => {
      if (pending.trim() !== '') onPiece(pending.trim());
      pending = '';
    },
  };
}
