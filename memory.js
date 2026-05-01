import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import { AzureChatOpenAI } from "@langchain/openai";
import * as z from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEMORY_PATH = path.join(__dirname, "memory.json");

export const ACTIVE_WEIGHT_THRESHOLD = 0.15;
const DECAY_FACTOR = 0.92; // gewichtsverlies per dag
const WEIGHT_BOOST = 1.5; // vermenigvuldiger bij herhaalde vermelding
const MAX_WEIGHT = 3.0; // plafond voor memory-gewicht
const MAX_ACTIVE_MEMORIES = 8; // max memories in context-blok

let memoryCache = null;

export async function loadMemories() {
  if (memoryCache !== null) return memoryCache;
  try {
    const data = JSON.parse(await fs.readFile(MEMORY_PATH, "utf-8"));
    memoryCache = data.memories ?? [];
    return memoryCache;
  } catch {
    memoryCache = [];
    return memoryCache;
  }
}

export async function saveMemories(memories) {
  memoryCache = memories;
  await fs.writeFile(MEMORY_PATH, JSON.stringify({ memories }, null, 2));
}

export function applyDecay(memories) {
  const now = Date.now();
  return memories.map((m) => {
    const daysSince = Math.floor(
      (now - new Date(m.lastUpdated).getTime()) / 86400000,
    );
    return { ...m, weight: m.weight * Math.pow(DECAY_FACTOR, daysSince) };
  });
}

export function updateMemories(memories, extracted) {
  const today = new Date().toISOString().slice(0, 10);
  const updated = [...memories];

  for (const { content, relatedId } of extracted) {
    if (relatedId) {
      const idx = updated.findIndex((m) => m.id === relatedId);
      if (idx !== -1) {
        updated[idx] = {
          ...updated[idx],
          weight: Math.min(updated[idx].weight * WEIGHT_BOOST, MAX_WEIGHT),
          mentionCount: updated[idx].mentionCount + 1,
          lastUpdated: today,
        };
        continue;
      }
    }
    updated.push({
      id: randomUUID(),
      content,
      weight: 1.0,
      mentionCount: 1,
      createdAt: today,
      lastUpdated: today,
    });
  }

  return updated;
}

export function buildContextBlock(memories) {
  const active = memories
    .filter((m) => m.weight >= ACTIVE_WEIGHT_THRESHOLD)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_ACTIVE_MEMORIES);

  if (active.length === 0) return "";

  const lines = active.map((m) =>
    m.mentionCount > 1
      ? `• ${m.content} (${m.mentionCount}x besproken)`
      : `• ${m.content}`,
  );

  return `[ACHTERGRONDGEHEUGEN — alleen gebruiken als de gebruiker dit onderwerp ZELF aansnijdt. Breng dit NOOIT zelf ter sprake.]\n${lines.join("\n")}`;
}

const ExtractionSchema = z.object({
  memories: z.array(
    z.object({
      content: z
        .string()
        .describe(
          "Kort feitelijk gegeven, max 1 zin, in tweede persoon (je/jij). Bijv. 'Je hebt last van slaapproblemen.' niet 'De gebruiker heeft...'",
        ),
      relatedId: z
        .string()
        .optional()
        .describe("ID van bestaande memory als dit een herhaling is"),
    }),
  ),
});
const structured = new AzureChatOpenAI({ temperature: 0 }).withStructuredOutput(
  ExtractionSchema,
);

export async function extractMemories(conversationText, existingMemories) {
  const active = existingMemories.filter(
    (m) => m.weight >= ACTIVE_WEIGHT_THRESHOLD,
  );
  const result = await structured.invoke([
    {
      role: "system",
      content: `Extraheer 0-3 key facts uit dit gesprek die relevant zijn voor toekomstige sessies.
Feiten moeten concreet en verifieerbaar zijn (geen aannames). Schrijf in tweede persoon (je/jij). Bijv. "Je hebt last van slaapproblemen." — nooit "De gebruiker heeft...".
Geef relatedId mee als een feit al in de bestaande memories staat.
Bestaande memories: ${JSON.stringify(active)}`,
    },
    { role: "user", content: conversationText },
  ]);
  return result.memories ?? [];
}
