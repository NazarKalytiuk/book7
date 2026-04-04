/**
 * Persistent config stored at ~/.book7.json
 */

import { readFileSync, writeFileSync } from "fs";
import { join } from "path";

interface Config {
  apiUrl?: string;
  ragUrl?: string;
}

const CONFIG_PATH = join(
  process.env.HOME || process.env.USERPROFILE || ".",
  ".book7.json",
);

export function loadConfig(): Config {
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf-8"));
  } catch {
    return {};
  }
}

export function saveConfig(config: Config): void {
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");
}

export function resolveApiUrl(config: Config): string | undefined {
  return config.apiUrl || config.ragUrl;
}
