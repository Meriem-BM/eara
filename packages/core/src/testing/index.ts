// @eara/core/testing: stand-ins for the models, a fixed clock and fixed ids, for
// tests and nothing else (dependency-cruiser keeps it out of production code).
// Stores have no fake: tests that need one use Postgres.

export { fakeEmbedder } from './embedder.ts';
export { fakeAnswerer, fakeExtractor, fakeQueryPlanner, fakeResolver } from './models.ts';
export { type FixedClock, fixedClock, sequentialIds, testUuid } from './runtime.ts';
