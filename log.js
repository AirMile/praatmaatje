import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MOOD_LOG_PATH = path.join(__dirname, "mood-log.json");

export async function readLog() {
  try {
    return JSON.parse(await fs.readFile(MOOD_LOG_PATH, "utf-8"));
  } catch {
    return [];
  }
}

export function recentEntries(log, days = 7) {
  const since = new Date();
  since.setDate(since.getDate() - days);
  return log.filter((e) => new Date(e.timestamp) >= since);
}
