// `pnpm cli ingest <file.json> --workspace <id> --person <id>` and
// `pnpm cli ask "<question>" --workspace <id> --person <id>` (SPEC §7.4)
// land with the write and read paths.
const [command] = process.argv.slice(2);
console.error(`cli: "${command ?? ''}" is not implemented yet. Commands coming: ingest, ask.`);
process.exit(1);
