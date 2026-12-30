import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const FILE = fileURLToPath(new URL("../../../../../compose.yaml", import.meta.url));

/** The names of the settings that a container gets on a server. */
export function settingsOf(service: string): string[] {
  const read = ["compose", "-f", FILE, "config", "--no-interpolate", "--format", "json"];
  // What the command prints for a file it has just accepted.
  const { services } = JSON.parse(execFileSync("docker", read, { encoding: "utf8" })) as {
    services: Record<string, { environment: object }>;
  };
  return Object.keys(services[service]!.environment).sort();
}
