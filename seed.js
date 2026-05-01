import { promises as fs } from "fs";
import { randomUUID } from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function ts(dateStr, hh, mm) {
  return new Date(
    `${dateStr}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00.000Z`,
  ).toISOString();
}

function nlDate(dateStr) {
  return new Date(dateStr).toLocaleDateString("nl-NL");
}

const entries = [
  {
    date: "2026-04-24",
    hh: 6,
    mm: 30,
    mood: 7,
    habits: ["sport", "goed-geslapen"],
  },
  {
    date: "2026-04-25",
    hh: 7,
    mm: 5,
    mood: 8,
    habits: ["sport", "buiten-geweest"],
  },
  {
    date: "2026-04-26",
    hh: 8,
    mm: 15,
    mood: 9,
    habits: ["sport", "buiten-geweest", "meditatie"],
  },
  { date: "2026-04-26", hh: 18, mm: 0, mood: 8, habits: ["gezond-gegeten"] },
  { date: "2026-04-27", hh: 12, mm: 0, mood: 5, habits: ["goed-geslapen"] },
  { date: "2026-04-28", hh: 5, mm: 45, mood: 4, habits: [] },
  { date: "2026-04-28", hh: 19, mm: 0, mood: 5, habits: ["goed-geslapen"] },
  {
    date: "2026-04-29",
    hh: 6,
    mm: 30,
    mood: 6,
    habits: ["meditatie", "gezond-gegeten"],
  },
  {
    date: "2026-04-30",
    hh: 7,
    mm: 10,
    mood: 7,
    habits: ["sport", "buiten-geweest"],
  },
];

const moodLog = entries.map(({ date, hh, mm, mood, habits }) => ({
  timestamp: ts(date, hh, mm),
  date: nlDate(date),
  mood,
  habits,
  notes: "",
}));

const memories = {
  memories: [
    {
      id: randomUUID(),
      content: "De gebruiker sport regelmatig, bij voorkeur in de ochtend.",
      weight: 1.5,
      mentionCount: 2,
      createdAt: "2026-04-25",
      lastUpdated: "2026-04-30",
    },
    {
      id: randomUUID(),
      content: "De gebruiker ervaart maandag als de drukste en zwaarste dag.",
      weight: 1.0,
      mentionCount: 1,
      createdAt: "2026-04-28",
      lastUpdated: "2026-04-28",
    },
  ],
};

await fs.writeFile(
  path.join(__dirname, "mood-log.json"),
  JSON.stringify(moodLog, null, 2),
);
await fs.writeFile(
  path.join(__dirname, "memory.json"),
  JSON.stringify(memories, null, 2),
);

console.log(`mood-log: ${moodLog.length} entries geschreven`);
console.log(`memory: ${memories.memories.length} herinneringen geschreven`);
