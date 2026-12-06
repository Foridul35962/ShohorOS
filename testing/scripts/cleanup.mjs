// node testing/scripts/cleanup.mjs -> deletes only documents CREATED during test runs in the guarded test DB. Never drops anything.
import { runTs } from "./_tsx.mjs";
runTs("cleanup.ts");
