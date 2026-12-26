import { type EvalWiring, wireEval } from '../../wiring.ts';

/** Connects the real models and the database, and always closes them afterwards. */
export async function withWiring(work: (wiring: EvalWiring) => Promise<void>): Promise<void> {
  const wiring = await wireEval(process.env);
  try {
    await work(wiring);
  } finally {
    await wiring.close();
  }
}
