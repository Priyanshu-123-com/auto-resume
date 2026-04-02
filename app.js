const state = {
  config: null,
  session: null
};

const elements = {
  connectLinkedInButton: document.querySelector("#connectLinkedInButton"),
  connectDemoButton: document.querySelector("#connectDemoButton"),
  syncNowButton: document.querySelector("#syncNowButton"),
  simulateAchievementButton: document.querySelector("#simulateAchievementButton"),
  saveResumeButton: document.querySelector("#saveResumeButton"),
  printResumeButton: document.querySelector("#printResumeButton"),
  disconnectButton: document.querySelector("#disconnectButton"),
  saveProfileButton: document.querySelector("#saveProfileButton"),
  connectionStatus: document.querySelector("#connectionStatus"),
  oauthStatus: document.querySelector("#oauthStatus"),
  syncStatus: document.querySelector("#syncStatus"),
  pendingMetric: document.querySelector("#pendingMetric"),
  totalMetric: document.querySelector("#totalMetric"),
  lastSyncMetric: document.querySelector("#lastSyncMetric"),
  providerCards: document.querySelector("#providerCards"),
  achievementFeed: document.querySelector("#achievementFeed"),
  generatedBullets: document.querySelector("#generatedBullets"),
  bulletCount: document.querySelector("#bulletCount"),
  resumeName: document.querySelector("#resumeName"),
  resumeHeadline: document.querySelector("#resumeHeadline"),
  resumeSummary: document.querySelector("#resumeSummary"),
  resumeAchievements: document.querySelector("#resumeAchievements"),
  resumeSkills: document.querySelector("#resumeSkills"),
  architectureList: document.querySelector("#architectureList"),
  sourceBadge: document.querySelector("#sourceBadge"),
  profileMeta: document.querySelector("#profileMeta"),
  syncHistoryList: document.querySelector("#syncHistoryList"),
  nameInput: document.querySelector("#nameInput"),
  headlineInput: document.querySelector("#headlineInput"),
  targetRoleInput: document.querySelector("#targetRoleInput"),
  syncCadenceInput: document.querySelector("#syncCadenceInput"),
  summaryInput: document.querySelector("#summaryInput"),
  linkedinProviderInput: document.querySelector("#linkedinProviderInput"),
  issuerProviderInput: document.querySelector("#issuerProviderInput"),
  emailProviderInput: document.querySelector("#emailProviderInput"),
  feedTemplate: document.querySelector("#feedItemTemplate"),
  bulletTemplate: document.querySelector("#bulletTemplate"),
  providerTemplate: document.querySelector("#providerTemplate"),
  historyItemTemplate: document.querySelector("#historyItemTemplate"),
  noteBox: document.querySelector("#noteBox")
};

async function start() {
  bindEvents();
  await loadConfig();
  await loadSession();
  render();
}

function bindEvents() {
  elements.connectLinkedInButton.addEventListener("click", handleConnectLinkedIn);
  elements.connectDemoButton.addEventListener("click", handleConnectDemo);
  elements.syncNowButton.addEventListener("click", handleSyncNow);
  elements.simulateAchievementButton.addEventListener("click", handleSimulateAchievement);
  elements.saveResumeButton.addEventListener("click", handleSaveResume);
  elements.printResumeButton.addEventListener("click", () => window.print());
  elements.disconnectButton.addEventListener("click", handleDisconnect);
  elements.saveProfileButton.addEventListener("click", handleSaveProfile);
}

async function loadConfig() {
  try {
    state.config = await fetchJson("/api/config");
    state.config.apiAvailable = true;
  } catch (error) {
    state.config = {
      linkedinConfigured: false,
      callbackUrl: null,
      apiAvailable: false
    };
    setNote("Start the local server with `npm start` so the MVP can talk to the backend.");
  }
}

async function loadSession() {
  try {
    state.session = await fetchJson("/api/session");
  } catch (error) {
    state.session = createFallbackSession();
  }
}

function handleConnectLinkedIn() {
  if (state.config?.apiAvailable === false) {
    setNote("The backend is offline. Run `npm start`, then try Connect LinkedIn again.");
    return;
  }

  if (!state.config?.linkedinConfigured) {
    setNote("Add your LinkedIn app credentials in `.env` first, then use Connect LinkedIn.");
    return;
  }

  window.location.href = "/auth/linkedin/start";
}

async function handleConnectDemo() {
  try {
    state.session = await fetchJson("/api/demo/connect", { method: "POST" });
    setNote("Demo account connected. You can now simulate achievements and run sync.");
    render();
  } catch (error) {
    setNote("Demo mode could not start. Make sure the local server is running.");
  }
}

async function handleSyncNow() {
  if (!state.session?.connected) {
    setNote("Connect an account first so the sync worker has a source.");
    return;
  }

  try {
    state.session = await fetchJson("/api/sync/run", { method: "POST" });
    setNote("Sync completed and the resume draft was refreshed.");
    render();
  } catch (error) {
    setNote("Sync failed. Reconnect the account or restart the backend.");
  }
}

async function handleSimulateAchievement() {
  if (!state.session?.connected) {
    setNote("Connect an account first, then simulate incoming achievements.");
    return;
  }

  try {
    state.session = await fetchJson("/api/feed/simulate", { method: "POST" });
    setNote("A new achievement arrived in the feed. Run auto-sync to add it to the resume.");
    render();
  } catch (error) {
    setNote("Could not simulate a new achievement right now.");
  }
}

async function handleDisconnect() {
  try {
    state.session = await fetchJson("/api/auth/logout", { method: "POST" });
    setNote("Workspace reset. You can reconnect or use demo mode again.");
    render();
  } catch (error) {
    setNote("Reset failed because the backend is unavailable.");
  }
}

async function handleSaveProfile() {
  try {
    state.session = await fetchJson("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: elements.nameInput.value,
        headline: elements.headlineInput.value,
        targetRole: elements.targetRoleInput.value,
        summary: elements.summaryInput.value
      })
    });

    state.session = await fetchJson("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        syncCadence: elements.syncCadenceInput.value,
        providers: {
          linkedin: elements.linkedinProviderInput.checked,
          issuers: elements.issuerProviderInput.checked,
          email: elements.emailProviderInput.checked
        }
      })
    });

    setNote("Profile and sync preferences saved.");
    render();
  } catch (error) {
    setNote("Could not save profile settings. Make sure the backend is running.");
  }
}

function handleSaveResume() {
  if (!state.session?.resume) {
    setNote("Nothing to export yet.");
    return;
  }

  const resume = state.session.resume;
  const lines = [
    resume.name,
    resume.headline,
    "",
    "SUMMARY",
    resume.summary,
    "",
    "ACHIEVEMENTS",
    ...resume.achievements.map((item) => `- ${item}`),
    "",
    "SKILLS",
    resume.skills.join(", ")
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(resume.name || "resume-relay")}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  setNote("Resume exported as a text file.");
}

function render() {
  syncFormInputs();
  renderStatus();
  renderProviders();
  renderFeed();
  renderHistory();
  renderResume();
  renderBullets();
  renderArchitecture();
}

function syncFormInputs() {
  const session = state.session || createFallbackSession();
  elements.nameInput.value = session.resume?.name || "";
  elements.headlineInput.value = session.resume?.headline || "";
  elements.targetRoleInput.value = session.settings?.targetRole || "";
  elements.syncCadenceInput.value = session.settings?.syncCadence || "Daily";
  elements.summaryInput.value = session.resume?.summary || "";
  elements.linkedinProviderInput.checked = Boolean(session.settings?.providers?.linkedin);
  elements.issuerProviderInput.checked = Boolean(session.settings?.providers?.issuers);
  elements.emailProviderInput.checked = Boolean(session.settings?.providers?.email);
}

function renderStatus() {
  const connected = Boolean(state.session?.connected);
  const mode = state.session?.mode || "disconnected";
  const config = state.config || {};
  const metrics = state.session?.metrics || { pendingItems: 0, totalAchievements: 0, lastSyncCount: 0 };

  elements.connectionStatus.textContent = connected
    ? `Connected (${mode})`
    : "Not connected";
  elements.oauthStatus.textContent = config.apiAvailable === false
    ? "Backend offline"
    : config.linkedinConfigured
      ? "OAuth ready"
      : "Credentials missing";
  elements.syncStatus.textContent = state.session?.lastSyncAt
    ? `Last sync: ${formatDate(state.session.lastSyncAt)}`
    : "No sync yet";
  elements.sourceBadge.textContent = connected
    ? `${state.session.profile.provider} linked`
    : "Awaiting account link";
  elements.profileMeta.textContent = connected
    ? `${state.session.profile.name} | ${state.session.profile.email}`
    : "Connect LinkedIn or start demo mode to test the sync pipeline.";
  elements.pendingMetric.textContent = String(metrics.pendingItems || 0);
  elements.totalMetric.textContent = String(metrics.totalAchievements || 0);
  elements.lastSyncMetric.textContent = String(metrics.lastSyncCount || 0);

  elements.syncNowButton.disabled = !connected;
  elements.simulateAchievementButton.disabled = !connected;
  elements.saveResumeButton.disabled = !connected;
}

function renderProviders() {
  const providers = state.session?.providers || [];
  elements.providerCards.innerHTML = "";

  providers.forEach((provider) => {
    const node = elements.providerTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".provider-name").textContent = provider.name;
    node.querySelector(".provider-status").textContent = provider.status;
    node.querySelector(".provider-detail").textContent = provider.detail;
    elements.providerCards.appendChild(node);
  });
}

function renderFeed() {
  const feed = state.session?.feed || [];
  elements.achievementFeed.innerHTML = "";

  if (!feed.length) {
    const empty = document.createElement("li");
    empty.className = "feed-item";
    empty.textContent = "No achievements in the feed yet. Connect an account or simulate one.";
    elements.achievementFeed.appendChild(empty);
    return;
  }

  feed.forEach((entry) => {
    const node = elements.feedTemplate.content.firstElementChild.cloneNode(true);
    const status = entry.syncedToResume ? "Synced" : "Pending";
    node.querySelector(".feed-title").textContent = `${entry.title} (${status})`;
    node.querySelector(".feed-meta").textContent =
      `${entry.source} | ${entry.kind} | ${formatDate(entry.timestamp)}`;
    node.querySelector(".feed-body").textContent = entry.description;
    elements.achievementFeed.appendChild(node);
  });
}

function renderHistory() {
  const history = state.session?.syncHistory || [];
  elements.syncHistoryList.innerHTML = "";

  if (!history.length) {
    const item = document.createElement("li");
    item.className = "history-item";
    item.textContent = "No sync jobs yet. Run auto-sync after connecting a source.";
    elements.syncHistoryList.appendChild(item);
    return;
  }

  history.forEach((entry) => {
    const node = elements.historyItemTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".history-title").textContent =
      `${formatDate(entry.timestamp)} | ${entry.itemsProcessed} bullets generated`;
    node.querySelector(".history-meta").textContent = `${entry.mode} mode | ${entry.sourceMix}`;
    elements.syncHistoryList.appendChild(node);
  });
}

function renderBullets() {
  const bullets = state.session?.lastGeneratedBullets || [];
  elements.generatedBullets.innerHTML = "";

  bullets.forEach((bullet) => {
    const node = elements.bulletTemplate.content.firstElementChild.cloneNode(true);
    node.textContent = bullet;
    elements.generatedBullets.appendChild(node);
  });

  elements.bulletCount.textContent = `${bullets.length} ${bullets.length === 1 ? "bullet" : "bullets"}`;
}

function renderResume() {
  const resume = state.session?.resume || {
    name: "Your Name",
    headline: "Your LinkedIn-connected resume draft",
    summary:
      "Connect LinkedIn and achievement sources to keep this resume current automatically.",
    achievements: [
      "Resume bullets will appear here after the sync engine processes a new achievement."
    ],
    skills: ["Continuous learning", "Automation", "Career growth"]
  };

  elements.resumeName.textContent = resume.name;
  elements.resumeHeadline.textContent = resume.headline;
  elements.resumeSummary.textContent = resume.summary;
  elements.resumeSkills.textContent = resume.skills.join(", ");
  elements.resumeAchievements.innerHTML = "";

  resume.achievements.forEach((item) => {
    const node = elements.bulletTemplate.content.firstElementChild.cloneNode(true);
    node.textContent = item;
    elements.resumeAchievements.appendChild(node);
  });
}

function renderArchitecture() {
  const items = [
    state.config?.apiAvailable === false
      ? "The backend is currently offline, so connected-account actions are paused until `npm start` is running."
      : state.config?.linkedinConfigured
        ? "LinkedIn OAuth is configured on the server using official OpenID Connect scopes."
        : "LinkedIn OAuth placeholders are wired, but `.env` credentials are still needed.",
    "Session data now persists locally so the MVP survives server restarts.",
    "Incoming achievements can come from LinkedIn, issuer connectors, or email parsing workflows.",
    "Sync history and profile preferences make the product demoable as a real first release."
  ];

  elements.architectureList.innerHTML = "";
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    elements.architectureList.appendChild(li);
  });
}

function setNote(message) {
  elements.noteBox.textContent = message;
}

function formatDate(value) {
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

function createFallbackSession() {
  return {
    connected: false,
    mode: "offline",
    profile: {
      provider: "LinkedIn",
      name: "Backend offline",
      email: "Run npm start",
      headline: ""
    },
    settings: {
      targetRole: "Product Analyst",
      syncCadence: "Daily",
      providers: {
        linkedin: true,
        issuers: true,
        email: false
      }
    },
    providers: [
      {
        name: "Backend API",
        status: "Offline",
        detail: "Start the local server so Connect, Sync, and profile actions can work."
      }
    ],
    feed: [],
    syncHistory: [],
    lastGeneratedBullets: [],
    lastSyncAt: null,
    metrics: {
      pendingItems: 0,
      totalAchievements: 0,
      lastSyncCount: 0
    },
    resume: {
      name: "Your Name",
      headline: "Your LinkedIn-connected resume draft",
      summary:
        "Connect LinkedIn and achievement sources to keep this resume current automatically.",
      achievements: [
        "Resume bullets will appear here after the sync engine processes a new achievement."
      ],
      skills: ["Continuous learning", "Automation", "Career growth"]
    }
  };
}

start().catch((error) => {
  console.error(error);
  setNote("The app hit an unexpected error while loading.");
});
