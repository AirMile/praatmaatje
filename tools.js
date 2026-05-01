import { tool } from "langchain";
import * as z from "zod";
import { AzureOpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import path from "path";
import { fileURLToPath } from "url";
import { readLog, recentEntries } from "./log.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Singleton vectorstore — laadt eenmalig bij eerste aanroep
let vectorStore = null;
async function getVectorStore() {
  if (!vectorStore) {
    const docsPath = path.join(__dirname, "documents");
    try {
      const embeddings = new AzureOpenAIEmbeddings({
        azureOpenAIApiEmbeddingsDeploymentName:
          process.env.AZURE_OPENAI_API_EMBEDDINGS_DEPLOYMENT_NAME,
      });
      vectorStore = await FaissStore.load(docsPath, embeddings);
      console.log("✅ Vectorstore geladen");
    } catch {
      throw new Error(
        `Vectorstore niet gevonden op ${docsPath}. Voer eerst 'npm run create' uit.`,
      );
    }
  }
  return vectorStore;
}

// Tool 1: zoek in welzijnsartikelen (RAG)
export const retrieve = tool(
  async ({ query }) => {
    console.log(`[TOOL] retrieve: "${query}"`);
    const store = await getVectorStore();
    const docs = await store.similaritySearch(query, 3);
    const results = docs.map((d) => ({
      content: d.pageContent,
      source: d.metadata.source,
    }));
    return JSON.stringify(results);
  },
  {
    name: "retrieve",
    description:
      "Zoek in de kennisbasis van welzijnsartikelen.\n\nRoep aan ALLEEN als het bericht een letterlijke vraag bevat om tips, advies of wat te doen — bijv. 'hoe kan ik beter slapen?', 'wat helpt bij stress?', 'heb je tips?'\n\nRoep NIET aan als:\n- De gebruiker positief nieuws deelt ('geweldig', 'energiek', 'goed gesporten')\n- De gebruiker een probleem beschrijft maar geen vraag stelt ('ik slaap slecht', 'voel me niet lekker')\n- De gebruiker iets afsluit ('oké', 'dank je', 'ik ga het proberen')\n- Het bericht geen expliciete hulpvraag bevat",
    schema: z.object({
      query: z
        .string()
        .describe(
          "De zoekterm of vraag om relevante welzijnsartikelen te vinden",
        ),
    }),
  },
);

// Tool 2: haal stemmingsgeschiedenis op
export const getMoodHistory = tool(
  async () => {
    console.log(`[TOOL] getMoodHistory`);
    const log = await readLog();
    const recent = recentEntries(log);
    if (recent.length === 0)
      return "Geen stemmingslogs gevonden voor de afgelopen 7 dagen.";
    return JSON.stringify(recent);
  },
  {
    name: "get_mood_history",
    description:
      "Haal de stemmingsgeschiedenis van de afgelopen 7 dagen op. Gebruik dit om trends te herkennen, te kijken hoe de week was, of context te geven aan adviezen.",
    schema: z.object({}),
  },
);

// Tool 3: haal het weer op (ENV credentials vereist)
export const getWeather = tool(
  async ({ city }) => {
    console.log(`[TOOL] getWeather: ${city}`);
    const apiKey = process.env.OPENWEATHERMAP_API_KEY;
    const url = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric&lang=nl`;
    const res = await fetch(url);
    const data = await res.json();
    if (!data.weather) return `Kon het weer voor ${city} niet ophalen.`;
    return `In ${city} is het ${data.weather[0].description}, ${Math.round(data.main.temp)}°C. Luchtvochtigheid: ${data.main.humidity}%.`;
  },
  {
    name: "get_weather",
    description:
      "Haal het huidige weer op voor een stad. Handig als de gebruiker vraagt of het goed weer is om buiten te zijn, of als het weer relevant is voor de stemming.",
    schema: z.object({
      city: z.string().describe("De naam van de stad"),
    }),
  },
);
