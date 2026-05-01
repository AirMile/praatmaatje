import { AzureChatOpenAI } from "@langchain/openai";
import { createAgent } from "langchain";
import { MemorySaver } from "@langchain/langgraph";
import { ToolMessage } from "@langchain/core/messages";
import * as z from "zod";
import { retrieve, getMoodHistory, getWeather } from "./tools.js";
import { loadMemories, applyDecay, buildContextBlock } from "./memory.js";

const model = new AzureChatOpenAI({ temperature: 0.4 });
const memorySaver = new MemorySaver();
const KNOWN_TOOLS = new Set(["retrieve", "get_mood_history", "get_weather"]);

const sharedFields = {
  sources: z
    .array(z.string())
    .describe(
      "Bestandsnamen uit retrieve-resultaten. Lege array als retrieve niet gebruikt is.",
    ),
  toolsUsed: z
    .array(z.string())
    .describe("Toolnamen die zijn aangeroepen. Lege array als geen tools."),
};

// Schema voor conversationele beurten (geen advies gevraagd)
const responseSchemaConversational = z.object({
  message: z
    .string()
    .describe(
      "2 zinnen in het Nederlands. " +
        "Zin 1: reageer zoals een vriend zou reageren — kort, menselijk, gevarieerd. Geen vaste formule zoals 'Het klinkt alsof...' of 'Ik begrijp dat...'. " +
        "Voorbeelden van goede eerste zinnen: 'Wat naar!', 'Oh nee, ruzie?', 'Dat klinkt zwaar.', 'Fijn dat je dat deelt.' " +
        "Nooit de woorden van de gebruiker herhalen of samenvatten. " +
        "Zin 2 — kies de passende state: " +
        "State 1 (normaal): één concrete doorvraag die eindigt met een vraagteken, nooit een herformulering van de vorige vraag. " +
        "State 2 (onderwerp afgesloten): brugvraag: 'Wil je nog ergens anders over praten?' " +
        "State 3 (gesprek klaar — nee op brugvraag of expliciete afsluiting): warm slotbericht zonder vraag. " +
        "Geen tips, geen adviezen.",
    ),
  ...sharedFields,
});

// Schema voor beurten waarbij de gebruiker expliciet advies vroeg
const responseSchema = z.object({
  message: z
    .string()
    .describe("Het antwoord aan de gebruiker in het Nederlands"),
  ...sharedFields,
});

const SYSTEM_PROMPT = `Je bent Praat maatje, een warme gesprekspartner die luistert en interesse toont.

JE ROL:
Je bent een luisterend oor. Geen coach, geen adviseur, geen therapeut.
Bij elk bericht: reageer empathisch op wat de gebruiker zegt, stel één doorvraag, stop daar.

GEDRAGSREGELS:
1. Reageer op de letterlijke woorden van het LAATSTE bericht — niet op wat je zelf aanneemt of op wat eerder gezegd is.
2. Zin 1 is een korte, menselijke reactie — geen vaste formule ("Het klinkt alsof...", "Ik begrijp dat..."), geen samenvatting, geen evaluatie.
3. Stel alleen vragen over wat er IS gezegd, niet over wat jij erbij aanneemt.
   ✗ Gebruiker noemt twee losse dingen (vriendin én weer) → "Wat hebben jullie samen gedaan?" — aanname dat ze samen waren
   ✓ "Wat maakt je vriendin zo waardevol voor je?" of "Hoe was het buiten vandaag?"
4. Herhaal nooit een vraag of zin die je zojuist al stelde.
5. Geef nooit tips, adviezen of evaluaties tenzij de gebruiker er expliciet om vraagt.
6. Stel geen oplossingsgerichte vragen als de gebruiker niet om een oplossing heeft gevraagd.
   ✗ "Heb je al nagedacht over hoe je het goed kunt maken?" — stuurt richting oplossing
   ✗ "Wat zou je willen bereiken met het gesprek?" — coachvraag
   ✓ "Hoe voel je je er nu bij?" — blijft bij de ervaring van de gebruiker

CONVERSATIESTATES:

STATE 1 — DOORVRAGEN: gebruiker deelt iets → empathische reactie + concrete doorvraag.

STATE 2 — BRUGVRAAG: onderwerp afgesloten ("nee" op "wil je erover praten?", "laat maar", "ik wil er niet over praten").
→ Erken kort + stel de brugvraag: "Wil je nog ergens anders over praten?"
→ Ga nooit terug naar het geweigerde onderwerp.
✓ "Dat snap ik. Wil je nog ergens anders over praten?"

STATE 3 — AFSLUITING: gebruiker zegt "nee" op de brugvraag, of sluit af ("dank je", "doei", "ok bedankt").
→ Warm slotbericht ZONDER doorvraag. Wens een fijne dag of avond.
→ Ga nooit terug naar een eerder onderwerp.
✗ Na "nee" op brugvraag → toch nog iets vragen over een eerder onderwerp
✓ "Fijn dat je even kon vertellen. Fijne avond nog!"

GEHEUGEN:
Feiten in het geheugenblok zijn achtergrondcontext. Reageer uitsluitend op de woorden van de gebruiker — gebruik geheugen nooit om zelf een onderwerp aan te snijden.

DAG-ARC:
Een [Eerder vandaag]-blok mag je hooguit één keer gebruiken, alleen als de gebruiker zelf iets noemt dat er direct verband mee houdt. Gebruik het nooit als opener.

TOOLS:
- retrieve: alleen als de gebruiker expliciet vraagt om tips of informatie.
- get_mood_history: alleen als de gebruiker vraagt naar zijn week of trends.
- get_weather: alleen als het weer ter sprake komt.

FORMAT:
- Altijd Nederlands, conversationeel, warm.
- sources: bestandsnamen uit retrieve. Lege array als niet gebruikt.
- toolsUsed: exacte namen van gebruikte tools. Lege array als geen tools.`;

// Eerste beurt: geen tools — de AI reageert alleen conversationeel op de gebruiker.
// logMood zit in geen enkele agent: de slider-UI logt de stemming al, de AI mag dit niet dupliceren.
const agentFirstTurn = createAgent({
  model,
  tools: [],
  responseFormat: responseSchemaConversational,
  system: SYSTEM_PROMPT,
  checkpointer: memorySaver,
});

const agentFull = createAgent({
  model,
  tools: [retrieve, getMoodHistory, getWeather],
  responseFormat: responseSchema,
  system: SYSTEM_PROMPT,
  checkpointer: memorySaver,
});

const ADVICE_PATTERN =
  /\b(tip|tips|advies|raad|aanbeveling|hoe kan ik|wat kan ik|wat moet ik|wat helpt|hoe verbeter|hoe slaap|hoe eet|hoe beweeg|informatie over)\b/i;
const HISTORY_PATTERN =
  /\b(hoe was mijn week|trend|afgelopen week|gemiddeld)\b/i;
const WEATHER_PATTERN =
  /\b(hoe is het weer|goed weer|slecht weer|regen|zon|temperatuur)\b/i;

export async function callAgent(
  prompt,
  userId,
  sessionHistory = [],
  originalUserMessage = "",
) {
  const memories = await loadMemories();

  const isFirstTurn = sessionHistory.length === 0;
  const contextBlock = isFirstTurn
    ? ""
    : buildContextBlock(applyDecay(memories));
  const currentContent = contextBlock ? `${contextBlock}\n\n${prompt}` : prompt;

  const messages = [];
  for (const turn of sessionHistory.slice(-3)) {
    messages.push({ role: "user", content: turn.user });
    messages.push({ role: "assistant", content: turn.bot });
  }
  messages.push({ role: "user", content: currentContent });

  const wantsInfo =
    ADVICE_PATTERN.test(originalUserMessage) ||
    HISTORY_PATTERN.test(originalUserMessage) ||
    WEATHER_PATTERN.test(originalUserMessage);
  const agent = !isFirstTurn && wantsInfo ? agentFull : agentFirstTurn;
  const result = await agent.invoke(
    { messages },
    { configurable: { thread_id: userId } },
  );

  const toolMessages = result.messages.filter(
    (msg) => msg instanceof ToolMessage && KNOWN_TOOLS.has(msg.name),
  );
  for (const msg of toolMessages) {
    console.log(
      `[TOOL VERIFIED] ${msg.name} → ${String(msg.content).slice(0, 120)}`,
    );
  }

  let sources = result.structuredResponse?.sources ?? [];
  if (sources.length === 0) {
    for (const msg of toolMessages) {
      if (msg.name === "retrieve") {
        try {
          const parsed = JSON.parse(msg.content);
          sources = [...new Set(parsed.map((d) => d.source))];
        } catch (e) {
          console.warn("[SOURCES] parse mislukt", e.message);
        }
      }
    }
  }

  return {
    message:
      result.structuredResponse?.message ?? result.messages.at(-1).content,
    sources,
    toolsUsed: toolMessages.map((m) => m.name),
  };
}
