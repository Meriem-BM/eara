/**
 * Cuts a streamed answer into pieces to speak. Speech can start on the first clause of
 * four words or more, before the sentence is done; after that, whole sentences, which
 * sound more natural than clauses.
 */
export function createPieceSplitter(onPiece: (piece: string) => void) {
  let pending = '';
  let first = true;
  const FIRST = /^(.*?(?:[.!?]|[,;:](?<=(?:\S+\s+){4}\S*[,;:])))\s+(.*)$/s;
  const NEXT = /^(.*?[.!?])\s+(.*)$/s;
  const emit = (piece: string) => {
    onPiece(piece.trim());
    first = false;
  };
  return {
    push: (text: string) => {
      pending += text;
      for (;;) {
        const match = pending.match(first ? FIRST : NEXT);
        if (match?.[1] === undefined) return;
        emit(match[1]);
        pending = match[2] ?? '';
      }
    },
    end: () => {
      if (pending.trim() !== '') emit(pending);
      pending = '';
    },
  };
}
