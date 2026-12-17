import { FILLER } from '../../common/constants/words.ts';

export const isFiller = (text: string): boolean => FILLER.test(text.trim());
