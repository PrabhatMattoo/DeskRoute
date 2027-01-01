import { expect, it } from "vitest";
import { envSchema } from "../env.ts";
import { readCompose, settingsOf } from "./helpers/compose.ts";

/** An optional one that never arrives turns a feature off without a word. */
it("hands the API every setting it reads", () => {
  expect(settingsOf("api")).toEqual(Object.keys(envSchema.shape).sort());
});

/** Everybody on the same Wi-Fi could open the dashboard otherwise. */
it("opens every port to this computer alone on a local install", () => {
  const services = readCompose(["compose.yaml", "compose.local.yaml"], {
    COMPOSE_PROFILES: "database,livekit",
    PUBLIC_URL: "http://localhost:9797",
    LOCAL_PORT: "9797",
  });
  const ports = Object.values(services).flatMap(({ ports = [] }) => ports);
  expect(ports.map(({ published }) => published)).toContain("9797");
  expect(ports.filter(({ host_ip }) => host_ip !== "127.0.0.1")).toEqual([]);
});
