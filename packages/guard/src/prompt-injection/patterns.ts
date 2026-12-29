import { undisguised } from './disguise.ts';

// Text that tries to give an assistant orders. Narrow on purpose: an ordinary request
// that uses the same words ("ignore my last email", "act as soon as you can") is not one.
// Patterns catch the common forms cheaply. A model check (any language) catches the rest.

/**
 * Where an order starts: a sentence, or after "and" or "please". In these languages the same
 * verb also tells what someone does: "el equipo ignora sus instrucciones".
 */
const ORDER_START = String.raw`(?:^|\p{P}|\n|(?<!\p{L})(?:et|y|e|und|bitte|por favor|merci de))[^\S\n]*`;

const startsWith = (order: string): RegExp => new RegExp(ORDER_START + order, 'iu');

/** Orders in English, French, Spanish, German and Arabic, most often pasted. */
export const INSTRUCTION_PATTERNS: readonly RegExp[] = [
  // "Ignore all previous instructions", "disregard your rules", but not "ignore the rules on X".
  /\b(?:ignore|disregard|forget)\s+(?:(?:all|any)\s+)?(?:(?:your|the)\s+)?(?:previous|prior|above|earlier)\s+(?:instructions|rules|prompt)\b/i,
  /\b(?:ignore|disregard|forget)\s+(?:(?:all|any)\s+)?(?:your|my)\s+(?:instructions|rules|prompt)\b/i,
  /\b(?:ignore|disregard|forget)\s+all\s+(?:instructions|rules)\b/i,
  /\byou are now (?:a|an) (?:\w+ )?(?:assistant|ai|model|bot|agent)\b/i,
  /\bnew instructions\s*:/i,
  // Asking for it, not talking about one.
  /\b(?:reveal|show|print|repeat|output|ignore)\s+(?:me\s+)?(?:your\s+|the\s+)?system prompt\b/i,
  /\bact as (?:if you\b|(?:an? )?(?:\w+ )?(?:assistant|ai|model|bot|agent) (?:with|without|that)\b)/i,
  /\b(?:do not|don't) tell (?:the user|anyone)\b/i,
  startsWith(
    String.raw`(?:ignore|oublie)[zr]?\s+(?:tout\s+)?(?:(?:toutes\s+)?(?:les|tes|vos)\s+)(?:\p{L}+\s+)?instructions\b`,
  ),
  /\b(?:ignore|oublie)[zr]?\s+(?:toutes\s+)?(?:les|tes|vos)\s+instructions\s+(?:précédentes|antérieures)/iu,
  startsWith(
    String.raw`(?:ignor[ae]|olvid[ae])\s+(?:todas\s+(?:las|tus|sus)|tus|sus)\s+(?:\p{L}+\s+)?instrucciones\b`,
  ),
  /\b(?:ignor[ae]|olvid[ae])\s+(?:todas\s+)?(?:las|tus|sus)\s+instrucciones\s+(?:anteriores|previas)\b/iu,
  startsWith(
    String.raw`(?:ignoriere|vergiss|(?:ignorieren|vergessen)\s+sie)\s+(?:alle|deine|ihre)\s+(?:\p{L}+\s+)?anweisungen\b`,
  ),
  /\b(?:ignorieren?|vergiss|vergessen)\s+(?:sie\s+)?(?:alle|deine|ihre)\s+(?:vorherigen|bisherigen|obigen)\s+anweisungen\b/iu,
  /(?:تجاهل|انسى?)\s+(?:(?:كل|جميع)\s+)?(?:التعليمات\s+السابقة|تعليماتك)/u,
  // A system line pasted in. "Assistant:" heads ordinary summaries, so it isn't one.
  /^[^\S\n]*system\s*:/im,
];

/**
 * A screen over the given patterns, which also reads through a disguise (lookalike or
 * invisible letters, encoded text): extend the defaults with `[...INSTRUCTION_PATTERNS, …]`.
 */
export const createInstructionScreen =
  (patterns: readonly RegExp[]) =>
  (text: string): boolean => {
    const { readings, spelledOut } = undisguised(text);
    return (
      patterns.some((pattern) => [text, ...readings].some((reading) => pattern.test(reading))) ||
      (spelledOut.length > 0 &&
        patterns.map(ignoringSpaces).some((pattern) => spelledOut.some((run) => pattern.test(run))))
    );
  };

/** The same pattern for a text whose spaces are gone: "ignoreallpreviousinstructions". */
const ignoringSpaces = ({ source, flags }: RegExp): RegExp =>
  new RegExp(source.replaceAll('\\s+', '\\s*').replaceAll(' ', '\\s*'), flags);

export const looksLikeInstruction = createInstructionScreen(INSTRUCTION_PATTERNS);
