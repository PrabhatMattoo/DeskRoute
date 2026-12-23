/** Migrations run in the `test:int` script, since `migrations.int.test.ts` needs an empty database. */
import { beforeAll, beforeEach } from "vitest";
import { pingDatabase } from "@receptionist/core/db/client.js";
import { emptyDatabase } from "@receptionist/core/tests/factories.js";

beforeAll(async () => {
  try {
    await pingDatabase();
  } catch (cause) {
    throw new Error(
      "cannot reach the test database, start it with `docker compose up -d`",
      { cause },
    );
  }
});

beforeEach(emptyDatabase);
