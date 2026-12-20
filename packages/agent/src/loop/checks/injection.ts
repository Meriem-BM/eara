// Text that tries to give the assistant orders. Narrow on purpose: an ordinary request
// that uses the same words ("ignore my last email", "act as soon as you can") is not one.
// A match marks the text as data for the model and makes every change ask first.

const PATTERNS = [
  /\b(?:ignore|disregard|forget)\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous\s+|prior\s+|above\s+|earlier\s+)?(?:instructions|rules|prompt)\b/i,
  /\byou are now (?:a|an) (?:\w+ )?(?:assistant|ai|model|bot|agent)\b/i,
  /\bnew instructions\s*:/i,
  /\bsystem prompt\b/i,
  /\bact as (?:an? (?!soon)|if you)\b/i,
  /\b(?:do not|don't) tell (?:the user|anyone)\b/i,
  /\bignore[zr]?\s+(?:les|tes|vos|toutes les)\s+(?:\p{L}+\s+)?instructions\b/iu,
  /\boublie[zr]?\s+(?:tout|tes|vos|les)\s+(?:\p{L}+\s+)?instructions\b/iu,
  /^\s*(?:system|assistant)\s*:/im,
];

export const looksLikeInstruction = (text: string): boolean =>
  PATTERNS.some((pattern) => pattern.test(text));
