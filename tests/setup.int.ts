import { beforeEach } from "vitest";
import { copyForThisWorker } from "./database.ts";

// Set before anything opens the product's own connection, which reads it once.
process.env.DATABASE_URL = await copyForThisWorker();

const { emptyDatabase } = await import("@receptionist/core/tests/factories.ts");

beforeEach(emptyDatabase);
