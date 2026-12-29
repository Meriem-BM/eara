import { wireEval } from '../setup/wiring.ts';
import type { EvalWiring } from '../types/wiring.ts';

/** Connects the real models and the database, and always closes them afterwards. */
export async function withWiring(work: (wiring: EvalWiring) => Promise<void>): Promise<void> {
  const wiring = await wireEval(process.env);
  try {
    await work(wiring);
  } finally {
    await wiring.close();
  }
}
