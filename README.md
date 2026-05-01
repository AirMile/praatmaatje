# Praat maatje

Een dagelijkse welzijnscompanion die luistert, doorvraagt en op verzoek tips geeft uit een kennisbasis van welzijnsartikelen.

## Vereisten

- Node.js 20 of hoger
- Een Azure OpenAI-resource met twee deployments:
  - Een chat-model (bijv. `gpt-4o`)
  - Een embedding-model (bijv. `text-embedding-3-small`)
- Een OpenWeatherMap API-sleutel (gratis tier volstaat)

## Installatie

**1. Dependencies installeren**

```bash
npm install
```

**2. Omgevingsvariabelen instellen**

Maak een `.env`-bestand aan in de projectmap:

```env
AZURE_OPENAI_API_KEY=jouw-sleutel
AZURE_OPENAI_API_INSTANCE_NAME=jouw-resource-naam
AZURE_OPENAI_API_DEPLOYMENT_NAME=jouw-chat-deployment
AZURE_OPENAI_API_VERSION=2024-08-01-preview
AZURE_OPENAI_API_EMBEDDINGS_DEPLOYMENT_NAME=jouw-embedding-deployment
OPENWEATHERMAP_API_KEY=jouw-weer-sleutel
```

**3. Vectorstore aanmaken**

De kennisbasis (5 welzijnsartikelen) moet eenmalig worden omgezet naar een FAISS-vectorstore:

```bash
npm run create
```

Dit leest de `.txt`-bestanden uit `public/originals/`, splitst ze in chunks en slaat de vectorstore op in `documents/`.

## Starten

```bash
npm start
```

De app is daarna beschikbaar op [http://localhost:3000](http://localhost:3000).

## Projectstructuur

```
├── agent.js          # LangChain agent met twee modi (conversationeel / full)
├── server.js         # Express API-server
├── tools.js          # Tools: retrieve, get_mood_history, get_weather
├── memory.js         # Geheugen: laden, opslaan, decay, context bouwen
├── create.js         # Eenmalig script: vectorstore aanmaken
├── memory.json       # Persistente gebruikersherinneringen
├── mood-log.json     # Stemming- en gewoontenlog
├── documents/        # FAISS-vectorstore (gegenereerd door create.js)
└── public/
    ├── index.html
    ├── app.js
    ├── style.css
    └── originals/    # Bronbestanden voor de kennisbasis (.txt)
```

## Scripts

| Commando         | Beschrijving                                     |
| ---------------- | ------------------------------------------------ |
| `npm start`      | Start de server (met `--watch` voor auto-reload) |
| `npm run create` | Bouw de FAISS-vectorstore opnieuw op             |
