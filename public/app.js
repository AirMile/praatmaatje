let userId = localStorage.getItem("praatmaatje-userid");
if (!userId) {
  userId = crypto.randomUUID();
  localStorage.setItem("praatmaatje-userid", userId);
}

const pager = document.querySelector(".pager");
const slider = document.getElementById("moodSlider");
const moodValue = document.getElementById("moodValue");
const logBtn = document.getElementById("logBtn");
const endBtn = document.getElementById("endBtn");
const newDayBtn = document.getElementById("newDayBtn");
const messagesEl = document.getElementById("messages");
const chatForm = document.getElementById("chatForm");
const messageInput = document.getElementById("messageInput");
const sendBtn = chatForm.querySelector("button");
const insightsContent = document.getElementById("insightsContent");
const goEntryBtn = document.getElementById("goEntryBtn");
const goInsightsBtn = document.getElementById("goInsightsBtn");
const backToHomeBtn = document.getElementById("backToHomeBtn");
const homeSnippet = document.getElementById("homeSnippet");
const habitsSection = document.getElementById("habitsSection");
const habitCheckboxes = [...document.querySelectorAll(".habits-grid input")];

const CIRC = +(2 * Math.PI * 21).toFixed(1);

const cssVar = (name) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const COLOR_ACCENT = cssVar("--accent");
const COLOR_INK_MID = cssVar("--ink-mid");
const COLOR_INK_FAINT = cssVar("--ink-faint");

const MEMORY_MAX_WEIGHT = 3.0;
const MEMORY_ACTIVE_THRESHOLD = 0.15;
const MEMORY_DECAY_FACTOR = 0.92;

const TIPS = [
  "kleine gewoonten stapelen zijn beter dan grote doelen.",
  "je stemming 's ochtends voorspelt niet hoe de dag eindigt.",
  "bewegen — ook 10 minuten — verbetert je slaap.",
  "opschrijven wat je bezighoudt helpt je hoofd te legen.",
  "consistent zijn telt meer dan perfect zijn.",
  "reflectie na een zware dag versterkt je veerkracht.",
];

let pendingMoodContext = null;
let moodChart = null;

const OPENINGS = {
  ochtend: [
    "goedemorgen, hoe begin jij de dag?",
    "goedemorgen, wat staat er vandaag bij jou op?",
    "hey goedemorgen, hoe voel je je nu je de dag begint?",
  ],
  middag: [
    "hey, hoe loopt de dag tot nu toe?",
    "hoi, hoe gaat de middag?",
    "hey, hoe is het gegaan tot nu toe vandaag?",
  ],
  avond: [
    "hoi, hoe was je dag?",
    "goedenavond, wat wil je kwijt?",
    "hey, hoe was het vandaag? vertel gerust.",
  ],
  nacht: [
    "nog laat op, wat houdt je bezig?",
    "hey, wat speelt er vanavond?",
    "hoi, wat wil je kwijt?",
  ],
};

function getOpeningMessage() {
  const uur = new Date().getHours();
  const dagdeel =
    uur >= 6 && uur < 12
      ? "ochtend"
      : uur >= 12 && uur < 17
        ? "middag"
        : uur >= 17 && uur < 23
          ? "avond"
          : "nacht";
  const pool = OPENINGS[dagdeel];
  return pool[Math.floor(Math.random() * pool.length)];
}

function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Navigatie
function goToHome() {
  pager.classList.remove("show-entry", "show-chat", "show-insights");
}

async function goToEntry() {
  pager.classList.remove("show-chat", "show-insights");
  pager.classList.add("show-entry");

  // Pre-check gewoonten die vandaag al zijn gelogd
  const data = await fetch("/api/today")
    .then((r) => r.json())
    .catch(() => ({}));
  const done = new Set(data.habits ?? []);
  habitCheckboxes.forEach((cb) => {
    cb.checked = done.has(cb.value);
  });
  const allDone = done.size >= habitCheckboxes.length;
  habitsSection.classList.toggle("all-done", allDone);
}

function goToChat() {
  pager.classList.remove("show-entry", "show-insights");
  pager.classList.add("show-chat");
  messageInput.focus({ preventScroll: true });
}

function goToInsights() {
  pager.classList.remove("show-entry", "show-chat");
  pager.classList.add("show-insights");
}

async function renderHomeSnippet() {
  const data = await fetch("/api/today")
    .then((r) => r.json())
    .catch(() => ({ count: 0 }));
  if (data.count > 0) {
    const habitsStr = data.habits.length
      ? data.habits.join(" · ")
      : "geen gewoonten";
    const countStr = data.count > 1 ? ` · ${data.count} momenten` : "";
    homeSnippet.innerHTML = `
      <div class="snippet-today">
        <div class="snippet-mood-line">${data.avgMood}/10</div>
        <div class="snippet-habits-line">${esc(habitsStr)}</div>
        <div class="snippet-count-line">vandaag gelogd${countStr}</div>
      </div>`;
    goEntryBtn.textContent = "moment toevoegen";
  } else {
    const tip = TIPS[new Date().getDate() % TIPS.length];
    homeSnippet.innerHTML = `
      <div class="snippet-tip">
        <p>${esc(tip)}</p>
      </div>`;
  }
}

// Gesprek sluiten → session-end → inzichten
endBtn.addEventListener("click", async () => {
  endBtn.textContent = "opslaan...";
  endBtn.disabled = true;
  await fetch("/api/session-end", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  }).catch(() => {});
  messagesEl.innerHTML = "";
  await renderInsights();
  goToInsights();
  endBtn.textContent = "gesprek sluiten";
  endBtn.disabled = false;
});

newDayBtn.addEventListener("click", goToHome);
goEntryBtn.addEventListener("click", goToEntry);
backToHomeBtn.addEventListener("click", goToHome);
goInsightsBtn.addEventListener("click", async () => {
  await renderInsights();
  goToInsights();
});

// Mood slider
slider.addEventListener("input", () => {
  moodValue.textContent = Number(slider.value);
});

// Gewoonten: satisfying animatie als alles is aangevinkt
habitCheckboxes.forEach((cb) => {
  cb.addEventListener("change", () => {
    const allChecked = habitCheckboxes.every((c) => c.checked);
    if (allChecked) {
      habitCheckboxes.forEach((c, i) => {
        const item = c.closest(".habit-item");
        setTimeout(() => {
          item.classList.remove("popping");
          void item.offsetWidth;
          item.classList.add("popping");
        }, i * 55);
      });
      habitsSection.classList.add("all-done");
    } else {
      habitsSection.classList.remove("all-done");
    }
  });
});

// Stemming opslaan en naar chat gaan
logBtn.addEventListener("click", () => {
  const mood = Number(slider.value);
  const habits = [
    ...document.querySelectorAll(".habits-grid input:checked"),
  ].map((cb) => cb.value);

  const habitsTekst = habits.length ? habits.join(", ") : "geen";
  pendingMoodContext = `[Achtergrondcontext voor de AI, niet tonen aan gebruiker] Stemming vandaag: ${mood}/10. Gewoonten: ${habitsTekst}.`;

  habitCheckboxes.forEach((cb) => (cb.checked = false));
  habitsSection.classList.remove("all-done");
  slider.value = 5;
  moodValue.textContent = 5;

  goToChat();
  addMessage("bot", getOpeningMessage());

  fetch("/api/mood", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mood, habits, notes: "" }),
  }).catch(() => {});
});

// Chat berichten
function addMessage(role, content) {
  const wrapper = document.createElement("div");
  wrapper.className = `msg ${role}`;
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = content;
  wrapper.appendChild(bubble);
  messagesEl.appendChild(wrapper);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return wrapper;
}

function addThinking() {
  return addMessage("bot thinking", "praat maatje denkt na...");
}

const CHIP_TOPICS = [
  {
    pattern: /\b(slaap|slapen|wakker|moe|vermoeid|rust|uitgeput|insomnia)\b/i,
    chip: "meer tips over slaap",
  },
  {
    pattern: /\b(stress|druk|spanning|overprikkeld|overwelmd|burn.?out)\b/i,
    chip: "meer tips over stress",
  },
  {
    pattern:
      /\b(gewoonte|gewoonten|routine|sport|bewegen|meditatie|mediteren)\b/i,
    chip: "meer tips over gewoonten",
  },
  {
    pattern: /\b(stemming|humeur|emotie|gevoel|neerslachtig|angstig|somber)\b/i,
    chip: "meer tips over stemming",
  },
  {
    pattern:
      /\b(reflectie|reflecteren|dagboek|schrijven|verwerken|piekeren)\b/i,
    chip: "meer tips over reflectie",
  },
];

function detectTopicChips(msg) {
  const hits = CHIP_TOPICS.filter((t) => t.pattern.test(msg)).map(
    (t) => t.chip,
  );
  return hits.slice(0, 2);
}

function showSuggestions(chips) {
  document.querySelector(".suggestions")?.remove();
  const div = document.createElement("div");
  div.className = "suggestions";
  div.innerHTML = chips
    .map((c) => `<button class="suggestion-chip">${c}</button>`)
    .join("");
  div.querySelectorAll(".suggestion-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      div.remove();
      sendMessage(btn.textContent);
    });
  });
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function makeBadgeRow(labelText, items, badgeClass) {
  const div = document.createElement("div");
  div.className = "badges";
  const label = document.createElement("span");
  label.className = "badge-label";
  label.textContent = labelText;
  div.appendChild(label);
  for (const item of items) {
    const span = document.createElement("span");
    span.className = `badge ${badgeClass}`;
    span.textContent = item;
    div.appendChild(span);
  }
  return div;
}

function addBadges(wrapper, toolsUsed, sources) {
  if (toolsUsed?.length)
    wrapper.appendChild(makeBadgeRow("tools:", toolsUsed, "tool-badge"));
  if (sources?.length)
    wrapper.appendChild(makeBadgeRow("bronnen:", sources, "source-badge"));
}

async function sendMessage(prompt) {
  addMessage("user", prompt);
  sendBtn.disabled = true;
  const thinking = addThinking();

  let fullPrompt = prompt;
  if (pendingMoodContext) {
    fullPrompt = `${pendingMoodContext}\n\nBericht van gebruiker: ${prompt}`;
    pendingMoodContext = null;
  }

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: fullPrompt, userId }),
    });
    const data = await res.json();
    thinking.remove();
    const msgWrapper = addMessage("bot", data.message);
    addBadges(msgWrapper, data.toolsUsed, data.sources);
    const chips = detectTopicChips(prompt);
    if (chips.length > 0) showSuggestions(chips);
  } catch {
    thinking.remove();
    addMessage("bot", "er ging iets mis. probeer het opnieuw.");
  } finally {
    sendBtn.disabled = false;
    messageInput.focus();
  }
}

chatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = messageInput.value.trim();
  if (!prompt) return;
  messageInput.value = "";
  await sendMessage(prompt);
});

// ── Inzichten-scherm ─────────────────────────────────────────────

function ringColor(weight) {
  if (weight >= 1.5) return COLOR_ACCENT;
  if (weight >= 0.5) return COLOR_INK_MID;
  return COLOR_INK_FAINT;
}

function strengthLabel(weight) {
  if (weight >= 1.5) return "sterk";
  if (weight >= 0.5) return "normaal";
  return "vaag";
}

function cardOpacity(weight) {
  if (weight >= 1.0) return 1;
  if (weight >= 0.5) return 0.75;
  return 0.5;
}

function daysUntilArchive(weight) {
  return Math.ceil(
    Math.log(MEMORY_ACTIVE_THRESHOLD / weight) / Math.log(MEMORY_DECAY_FACTOR),
  );
}

function renderMemoryCard(m, archived = false) {
  const dashoffset = (
    CIRC *
    (1 - Math.min(m.weight / MEMORY_MAX_WEIGHT, 1))
  ).toFixed(1);
  const color = archived ? COLOR_INK_FAINT : ringColor(m.weight);
  const opacity = archived ? 0.35 : cardOpacity(m.weight);
  const pulse = !archived && m.mentionCount >= 3 && m.weight >= 1.5;

  const decayLine =
    !archived && m.weight < 0.5
      ? `<div class="memory-decay">verdwijnt over ~${daysUntilArchive(m.weight)} dagen</div>`
      : "";

  const metaLine = archived
    ? `<span class="memory-meta-item" style="color:${COLOR_INK_FAINT}">${m.mentionCount}× besproken</span>`
    : [
        `<span class="memory-meta-item" style="color:${color}">${strengthLabel(m.weight)}</span>`,
        `<span class="memory-meta-sep">·</span>`,
        `<span class="memory-meta-item memory-weight-num">${m.weight.toFixed(2)}</span>`,
        m.mentionCount > 1
          ? `<span class="memory-meta-sep">·</span><span class="memory-meta-item">${m.mentionCount}× besproken</span>`
          : "",
      ].join("");

  return `
    <div class="memory-card${pulse ? " pulse-glow" : ""}" style="opacity:${opacity}">
      <svg class="memory-ring" width="52" height="52" viewBox="0 0 52 52">
        <circle cx="26" cy="26" r="21" fill="none" stroke="#e8ddd0" stroke-width="5"/>
        <circle cx="26" cy="26" r="21" fill="none" stroke="${color}" stroke-width="5"
          stroke-dasharray="${CIRC}" stroke-dashoffset="${dashoffset}"
          stroke-linecap="round" transform="rotate(-90 26 26)"
          style="transition:stroke-dashoffset 0.6s ease"/>
      </svg>
      <div class="memory-body">
        <div class="memory-content">${esc(m.content)}</div>
        <div class="memory-meta-row">${metaLine}</div>
        ${decayLine}
      </div>
    </div>`;
}

async function renderInsights() {
  insightsContent.innerHTML = `<p class="insights-loading">laden...</p>`;

  const [{ memories }, history] = await Promise.all([
    fetch("/api/memories").then((r) => r.json()),
    fetch("/api/history").then((r) => r.json()),
  ]);

  const active = (memories ?? [])
    .filter((m) => m.weight >= MEMORY_ACTIVE_THRESHOLD)
    .sort((a, b) => new Date(b.lastUpdated) - new Date(a.lastUpdated));
  const archived = (memories ?? []).filter(
    (m) => m.weight < MEMORY_ACTIVE_THRESHOLD,
  );
  const recent = history.slice(-7);

  let html = `<div class="insights-section">
    <h2 class="insights-label">wat praat maatje over je weet</h2>
    ${
      active.length === 0
        ? `<p class="insights-empty">nog geen herinneringen. voer een gesprek om je profiel op te bouwen.</p>`
        : active.map((m) => renderMemoryCard(m)).join("")
    }
  </div>`;

  if (recent.length > 0) {
    html += `<div class="insights-section">
      <h2 class="insights-label">stemming deze week</h2>
      <div class="chart-wrapper"><canvas id="moodChart"></canvas></div>
    </div>`;
  }

  if (archived.length > 0) {
    html += `<div class="insights-section">
      <button class="archived-toggle">verlopen herinneringen (${archived.length}) ▾</button>
      <div class="archived-list hidden">
        ${archived.map((m) => renderMemoryCard(m, true)).join("")}
      </div>
    </div>`;
  }

  insightsContent.innerHTML = html;

  insightsContent
    .querySelector(".archived-toggle")
    ?.addEventListener("click", (e) => {
      const list = e.target.nextElementSibling;
      const nowHidden = list.classList.toggle("hidden");
      e.target.textContent = `verlopen herinneringen (${archived.length}) ${nowHidden ? "▾" : "▴"}`;
    });

  if (recent.length > 0) {
    moodChart?.destroy();
    const ctx = document.getElementById("moodChart")?.getContext("2d");
    if (ctx) {
      moodChart = new Chart(ctx, {
        type: "line",
        data: {
          labels: recent.map((e) => e.date),
          datasets: [
            {
              data: recent.map((e) => e.avgMood),
              borderColor: COLOR_ACCENT,
              backgroundColor: "rgba(201,119,74,0.12)",
              borderWidth: 2,
              tension: 0.4,
              fill: true,
              pointBackgroundColor: COLOR_ACCENT,
              pointRadius: 4,
            },
          ],
        },
        options: {
          responsive: true,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              min: 1,
              max: 10,
              grid: { color: "rgba(201,119,74,0.15)" },
              ticks: { color: COLOR_INK_MID, stepSize: 2 },
            },
            x: {
              grid: { color: "rgba(201,119,74,0.08)" },
              ticks: { color: COLOR_INK_MID, maxRotation: 30 },
            },
          },
        },
      });
    }
  }
}

renderHomeSnippet();
