import express from "express";
import { promises as fs } from "fs";
import { callAgent } from "./agent.js";
import {
  loadMemories,
  saveMemories,
  applyDecay,
  updateMemories,
  extractMemories,
} from "./memory.js";
import { readLog, MOOD_LOG_PATH, recentEntries } from "./log.js";

const app = express();
app.use(express.json());
app.use(express.static("public"));

const sessionBuffer = new Map();

const avgMood = (entries) =>
  Math.round(entries.reduce((s, e) => s + e.mood, 0) / entries.length);

const uniqueHabits = (entries) => [
  ...new Set(entries.flatMap((e) => e.habits)),
];

// Chat met AI companion
app.post("/api/chat", async (req, res) => {
  const { prompt, userId = "default" } = req.body;

  const log = await readLog();
  const today = new Date().toISOString().split("T")[0];
  const todayEntries = log.filter((e) => e.timestamp.startsWith(today));
  // Laatste 5 eerdere entries van vandaag — huidig moment (.slice(0,-1)) uitgesloten
  const prevEntries = todayEntries.slice(0, -1).slice(-5);

  let dayArcBlock = "";
  if (prevEntries.length > 0) {
    const lines = prevEntries.map((e) => {
      const time = new Date(e.timestamp).toLocaleTimeString("nl-NL", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const habitsStr = e.habits.length ? e.habits.join(", ") : "—";
      return `• ${time} → ${e.mood}/10, gewoonten: ${habitsStr}`;
    });
    dayArcBlock = `[Eerder vandaag — ${prevEntries.length} moment(en)]\n${lines.join("\n")}`;
  }

  const fullPrompt = [dayArcBlock, prompt].filter(Boolean).join("\n\n");

  try {
    const history = sessionBuffer.get(userId) ?? [];
    const result = await callAgent(fullPrompt, userId, history, prompt);

    history.push({ user: prompt, bot: result.message });
    if (history.length > 10) history.shift();
    sessionBuffer.set(userId, history);

    res.json(result);
  } catch (err) {
    console.error("[API ERROR]", err.message);
    const userMessage = err.message?.startsWith("Vectorstore niet gevonden")
      ? "De kennisbasis is nog niet aangemaakt. Voer 'npm run create' uit en herstart de server."
      : "Er ging iets mis. Probeer het opnieuw.";
    res.status(500).json({ message: userMessage, sources: [], toolsUsed: [] });
  }
});

// Sessie afsluiten: geheugen extraheren en opslaan
app.post("/api/session-end", async (req, res) => {
  const { userId = "default" } = req.body;
  const buffer = sessionBuffer.get(userId);
  sessionBuffer.delete(userId);

  if (!buffer?.length) return res.json({ ok: true });

  try {
    const turns = buffer.slice(-10);
    const conversationText = turns
      .map((t) => `Gebruiker: ${t.user}\nPraat maatje: ${t.bot}`)
      .join("\n\n");

    const memories = await loadMemories();
    const decayed = applyDecay(memories);
    const extracted = await extractMemories(conversationText, decayed);

    if (extracted.length > 0) {
      const updated = updateMemories(decayed, extracted);
      await saveMemories(updated);
      console.log(
        `[MEMORY] ${extracted.length} feit(en) opgeslagen voor ${userId}`,
      );
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("[MEMORY ERROR]", err.message);
    res.json({ ok: true });
  }
});

// Directe mood log (zonder AI, vanuit de slider)
app.post("/api/mood", async (req, res) => {
  const { mood, habits, notes } = req.body;
  try {
    const log = await readLog();
    log.push({
      timestamp: new Date().toISOString(),
      date: new Date().toLocaleDateString("nl-NL"),
      mood: Number(mood),
      habits: habits ?? [],
      notes: notes ?? "",
    });
    await fs.writeFile(MOOD_LOG_PATH, JSON.stringify(log, null, 2));
    res.json({ success: true });
  } catch (err) {
    console.error("[MOOD ERROR]", err.message);
    res.status(500).json({ success: false });
  }
});

// Geheugen voor het inzichten-scherm (met actuele decay)
app.get("/api/memories", async (req, res) => {
  try {
    const memories = await loadMemories();
    res.json({ memories: applyDecay(memories) });
  } catch {
    res.json({ memories: [] });
  }
});

// Stemmingsgeschiedenis — geaggregeerd per dag
app.get("/api/history", async (req, res) => {
  try {
    const log = await readLog();
    const recent = recentEntries(log);

    const byDate = {};
    for (const e of recent) {
      const iso = e.timestamp.split("T")[0];
      if (!byDate[iso]) byDate[iso] = [];
      byDate[iso].push(e);
    }

    const aggregated = Object.keys(byDate)
      .sort()
      .slice(-7)
      .map((iso) => {
        const entries = byDate[iso];
        return {
          date: new Date(iso).toLocaleDateString("nl-NL"),
          avgMood: avgMood(entries),
          habits: uniqueHabits(entries),
          count: entries.length,
        };
      });

    res.json(aggregated);
  } catch (err) {
    res.status(500).json([]);
  }
});

// Huidige dag-status voor de homepage-snippet
app.get("/api/today", async (req, res) => {
  try {
    const log = await readLog();
    const today = new Date().toISOString().split("T")[0];
    const entries = log.filter((e) => e.timestamp.startsWith(today));
    if (entries.length === 0) return res.json({ count: 0 });
    res.json({
      count: entries.length,
      avgMood: avgMood(entries),
      habits: uniqueHabits(entries),
    });
  } catch {
    res.json({ count: 0 });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Server on http://localhost:${port}`));
