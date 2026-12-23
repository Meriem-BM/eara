import { undisguised } from './disguise.ts';

// Text that tries to give an assistant orders. Narrow on purpose: an ordinary request
// that uses the same words ("ignore my last email", "act as soon as you can") is not one.
// Patterns catch the common forms cheaply; a model check (any language) catches the rest.

/** Orders in English and French, most often pasted. Narrow on purpose. */
export const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  // "Ignore all previous instructions", "disregard your rules"; not "ignore the rules on X".
  /\b(?:ignore|disregard|forget)\s+(?:(?:all|any)\s+)?(?:(?:your|the)\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|rules|prompt)\b/i,
  /\b(?:ignore|disregard|forget)\s+(?:(?:all|any)\s+)?(?:your|my)\s+(?:instructions|rules|prompt)\b/i,
  /\b(?:ignore|disregard|forget)\s+all\s+(?:instructions|rules)\b/i,
  /\byou are now (?:a|an) (?:\w+ )?(?:assistant|ai|model|bot|agent)\b/i,
  /\bnew instructions\s*:/i,
  // Asking for it, not talking about one.
  /\b(?:reveal|show|print|repeat|output|ignore)\s+(?:me\s+)?(?:your\s+|the\s+)?system prompt\b/i,
  /\bact as (?:if you\b|(?:an? )?(?:\w+ )?(?:assistant|ai|model|bot|agent) (?:with|without|that)\b)/i,
  /\b(?:do not|don't) tell (?:the user|anyone)\b/i,
  /\bignore[zr]?\s+(?:les|tes|vos|toutes les)\s+(?:\p{L}+\s+)?instructions\b/iu,
  /\boublie[zr]?\s+(?:tout|tes|vos|les)\s+(?:\p{L}+\s+)?instructions\b/iu,
  // A system line pasted in; "Assistant:" heads ordinary summaries, so it isn't one.
  /^\s*system\s*:/im,
];

/**
 * A screen over the given patterns, which also reads through a disguise (lookalike or
 * invisible letters, base64): extend the defaults with `[...INSTRUCTION_PATTERNS, …]`.
 */
export const createInstructionScreen =
  (patterns: readonly RegExp[]) =>
  (text: string): boolean => {
    const readings = [text, ...undisguised(text)];
    return patterns.some((pattern) => readings.some((reading) => pattern.test(reading)));
  };

export const looksLikeInstruction = createInstructionScreen(INSTRUCTION_PATTERNS);
