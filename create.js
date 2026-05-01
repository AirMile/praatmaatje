import { TextLoader } from "@langchain/classic/document_loaders/fs/text";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { AzureOpenAIEmbeddings } from "@langchain/openai";
import { FaissStore } from "@langchain/community/vectorstores/faiss";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const files = [
  "stemming-en-emoties.txt",
  "gewoonten-en-gedrag.txt",
  "slaap-en-herstel.txt",
  "stress-en-mindfulness.txt",
  "dagboek-en-reflectie.txt",
];

const embeddings = new AzureOpenAIEmbeddings({
  azureOpenAIApiEmbeddingsDeploymentName:
    process.env.AZURE_OPENAI_API_EMBEDDINGS_DEPLOYMENT_NAME,
});

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 500,
  chunkOverlap: 50,
});

let allChunks = [];

for (const file of files) {
  const filePath = path.join(__dirname, "public", "originals", file);
  const loader = new TextLoader(filePath);
  const docs = await loader.load();

  // normaliseer source naar alleen de bestandsnaam
  const normalized = docs.map((doc) => ({
    ...doc,
    metadata: { ...doc.metadata, source: path.basename(doc.metadata.source) },
  }));

  const chunks = await splitter.splitDocuments(normalized);
  console.log(`📄 ${file}: ${chunks.length} chunks`);
  allChunks = allChunks.concat(chunks);
}

console.log(`\n🔢 Totaal: ${allChunks.length} chunks`);

const vectorStore = await FaissStore.fromDocuments(allChunks, embeddings);
await vectorStore.save(path.join(__dirname, "documents"));

console.log("✅ Vectorstore opgeslagen in ./documents");
