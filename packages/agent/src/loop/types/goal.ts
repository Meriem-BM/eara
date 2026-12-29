export interface Completion {
  /** Parts the answer doesn't mention. */
  unaccounted: Part[];
  /** Parts it couldn't do, and why. These make the answer partial. */
  blocked: { part: Part; note: string | null }[];
  /** Claims without a valid citation. */
  unsupported: string[];
}

interface Part {
  id: string;
  text: string;
}

export interface Goal {
  text: string;
  parts: Part[];
}
