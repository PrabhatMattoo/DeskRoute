import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const pathOf = (file: string) =>
  fileURLToPath(new URL(`../../../../../${file}`, import.meta.url));

type Service = {
  environment: object;
  ports?: { host_ip?: string; published: string }[];
};

/** What Docker Compose makes of these files, with the settings given. */
export function readCompose(
  files: string[],
  settings: Record<string, string> | null,
): Record<string, Service> {
  const read = [
    "compose",
    ...files.flatMap((file) => ["-f", pathOf(file)]),
    "config",
    "--format",
    "json",
    ...(settings ? [] : ["--no-interpolate"]),
  ];
  const printed = execFileSync("docker", read, {
    encoding: "utf8",
    env: { ...process.env, ...settings },
  });
  // What the command prints for files it has just accepted.
  return (JSON.parse(printed) as { services: Record<string, Service> }).services;
}

/** The names of the settings that a container gets on a server. */
export const settingsOf = (service: string): string[] =>
  Object.keys(readCompose(["compose.yaml"], null)[service]!.environment).sort();
