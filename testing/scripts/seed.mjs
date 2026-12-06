// node testing/scripts/seed.mjs  -> seeds the DEDICATED test MongoDB (see .env.test). Guarded: refuses real data. Idempotent.
import { runTs } from "./_tsx.mjs";
runTs("index.ts");
