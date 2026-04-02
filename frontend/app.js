import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const API_BASE = (window.RESUME_RELAY_API_BASE || "").replace(/\/$/, "");
const SESSION_KEY = "resume-relay-session-id";
const SUPABASE_URL = window.RESUME_RELAY_SUPABASE_URL || "";
const SUPABASE_KEY = window.RESUME_RELAY_SUPABASE_PUBLISHABLE_KEY || "";
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const state = {
  config: null,
  session: null,
  sessionId: getStoredSessionId(),
  authUser: null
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
  handleLinkedInResultBanner();
  hydrateSessionFromUrl();
  bindEvents();
  await initializeAuth();
  await loadConfig();
  await loadSession();
  await syncSupabaseUserToBackend();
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

async function initializeAuth() {
  if (!supabase) {
    return;
  }

  const { data } = await supabase.auth.getSession();
  state.authUser = normalizeSupabaseUser(data.session?.user || null);
}

async function loadConfig() {
  try {
    state.config = await fetchJson("/api/config");
    state.config.apiAvailable = true;
  } catch (_error) {
    state.config = {
      linkedinConfigured: false,
      callbackUrl: null,
      apiAvailable: false
    };
  }
}

async function loadSession() {
  try {
    state.session = await fetchJson("/api/session");
  } catch (_error) {
    state.session = createFallbackSession();
  }
}

async function syncSupabaseUserToBackend() {
  if (!state.authUser || state.config?.apiAvailable === false) {
    return;
  }

  try {
    state.session = await fetchJson("/api/auth/supabase/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: state.authUser })
    });
  } catch (_error) {
    setNote("LinkedIn sign-in worked, but syncing the app profile still needs a reachable backend.");
  }
}

async function handleConnectLinkedIn() {
  if (!supabase) {
    setNote("Supabase Auth is not configured in the frontend yet.");
    return;
  }

  const redirectTo = window.location.origin + window.location.pathname;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "linkedin_oidc",
    options: { redirectTo }
  });

  if (error) {
    setNote(`LinkedIn sign-in could not start: ${error.message}`);
  }
}

async function handleConnectDemo() {
  try {
    state.session = await fetchJson("/api/demo/connect", { method: "POST" });
    setNote("Demo account connected. You can now simulate achievements and run sync.");
    render();
  } catch (_error) {
    setNote("Demo mode could not start. Make sure the backend is running.");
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
  } catch (_error) {
    setNote("Sync failed. Check that the backend service is deployed and reachable.");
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
  } catch (_error) {
    setNote("Could not simulate a new achievement right now.");
  }
}

async function handleDisconnect() {
  if (supabase) {
    await supabase.auth.signOut().catch(() => {});
    state.authUser = null;
  }

  try {
    state.session = await fetchJson("/api/auth/logout", { method: "POST" });
    setNote("Account disconnected.");
  } catch (_error) {
    state.session = createFallbackSession();
    setNote("Signed out from LinkedIn. Backend sync will work once the service URL is reachable.");
  }

  render();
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
  } catch (_error) {
    setNote("Could not save profile settings. Make sure the backend is reachable.");
  }
}

function handleSaveResume() {
  const resume = state.session?.resume;
  if (!resume) {
    setNote("Nothing to export yet.");
    return;
  }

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
  const connected = Boolean(state.session?.connected || state.authUser);
  const mode = state.session?.mode || (state.authUser ? "supabase" : "disconnected");
  const config = state.config || {};
  const metrics = state.session?.metrics || { pendingItems: 0, totalAchievements: 0, lastSyncCount: 0 };

  elements.connectionStatus.textContent = connected
    ? `Connected (${mode})`
    : "Not connected";
  elements.oauthStatus.textContent = supabase
    ? "Supabase Auth ready"
    : config.apiAvailable === false
      ? "Service setup needed"
      : config.linkedinConfigured
        ? "OAuth ready"
        : "Credentials missing";
  elements.syncStatus.textContent = state.session?.lastSyncAt
    ? `Last sync: ${formatDate(state.session.lastSyncAt)}`
    : "No sync yet";
  elements.sourceBadge.textContent = connected
    ? `${state.session?.profile?.provider || "LinkedIn"} linked`
    : "Awaiting account link";
  elements.profileMeta.textContent = state.authUser
    ? `${state.authUser.name} | ${state.authUser.email}`
    : "Connect LinkedIn to start syncing achievements into your resume.";
  elements.pendingMetric.textContent = String(metrics.pendingItems || 0);
  elements.totalMetric.textContent = String(metrics.totalAchievements || 0);
  elements.lastSyncMetric.textContent = String(metrics.lastSyncCount || 0);

  elements.syncNowButton.disabled = !state.session?.connected;
  elements.simulateAchievementButton.disabled = !state.session?.connected;
  elements.saveResumeButton.disabled = !state.session?.resume;
}

function renderProviders() {
  const providers =
    state.session?.providers ||
    [
      {
        name: "LinkedIn via Supabase",
        status: state.authUser ? "Connected" : "Ready",
        detail: "Supabase Auth handles the LinkedIn login flow directly in the frontend."
      }
    ];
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
    empty.textContent = state.authUser
      ? "LinkedIn is connected. Once the backend is reachable, synced achievements will appear here."
      : "No achievements in the feed yet. Connect an account or simulate one.";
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
    name: state.authUser?.name || "Your Name",
    headline: state.authUser ? "LinkedIn-connected resume draft" : "Your LinkedIn-connected resume draft",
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

function hydrateSessionFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get("sessionId");
  if (sessionId) {
    setStoredSessionId(sessionId);
    state.sessionId = sessionId;
    params.delete("sessionId");
    const nextUrl =
      window.location.pathname + (params.toString() ? `?${params.toString()}` : "") + window.location.hash;
    window.history.replaceState({}, "", nextUrl);
  }
}

function handleLinkedInResultBanner() {
  const params = new URLSearchParams(window.location.search);
  const result = params.get("linkedin");
  if (result === "connected") {
    setNote("LinkedIn account connected successfully.");
  } else if (result === "failed") {
    setNote(`LinkedIn sign-in failed${params.get("error") ? `: ${params.get("error")}` : "."}`);
  }
}

function ensureSessionId() {
  if (!state.sessionId) {
    state.sessionId = cryptoRandomId();
    setStoredSessionId(state.sessionId);
  }

  return state.sessionId;
}

function getStoredSessionId() {
  return window.localStorage.getItem(SESSION_KEY);
}

function setStoredSessionId(sessionId) {
  window.localStorage.setItem(SESSION_KEY, sessionId);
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

async function fetchJson(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const sessionId = ensureSessionId();
  headers.set("X-Session-Id", sessionId);

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers
  });

  const responseSessionId = response.headers.get("X-Session-Id");
  if (responseSessionId) {
    state.sessionId = responseSessionId;
    setStoredSessionId(responseSessionId);
  }

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

function normalizeSupabaseUser(user) {
  if (!user) {
    return null;
  }

  return {
    id: user.id,
    email: user.email || "Email unavailable",
    name:
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.user_metadata?.preferred_username ||
      user.email ||
      "Resume Relay User",
    headline: "LinkedIn-connected candidate",
    profileUrl: user.user_metadata?.avatar_url || null
  };
}

function createFallbackSession() {
  return {
    connected: false,
    mode: "setup",
    profile: {
      provider: "LinkedIn",
      name: state.authUser?.name || "Resume Relay",
      email: state.authUser?.email || "Sign in to continue",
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
        name: "LinkedIn via Supabase",
        status: state.authUser ? "Connected" : "Ready",
        detail: "Supabase Auth handles the login flow directly. Backend sync becomes available once the service URL is configured."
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
      name: state.authUser?.name || "Your Name",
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

function cryptoRandomId() {
  if (window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }

  return `session-${Date.now()}`;
}

start().catch((error) => {
  console.error(error);
  setNote("The app hit an unexpected error while loading.");
});
