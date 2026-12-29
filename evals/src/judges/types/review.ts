import type { Dimension } from '../constants/dimensions.ts';

export interface Agreement {
  dimension: Dimension;
  graded: number;
  agree: number;
  disagreements: string[];
}
