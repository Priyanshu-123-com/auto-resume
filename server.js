const crypto = require("crypto");
const express = require("express");
const fs = require("fs");
const path = require("path");

loadEnvFile();

const app = express();
const port = Number(process.env.PORT || 3000);
const oauthStates = new Map();
const dataDir = path.join(__dirname, "data");
const dataFile = path.join(dataDir, "store.json");
const frontendDir = path.join(__dirname, "frontend");
const allowedOrigin = process.env.FRONTEND_ORIGIN || "*";

app.use(express.json());
app.use((request, response, next) => {
  response.setHeader("Access-Control-Allow-Origin", allowedOrigin);
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Session-Id");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");

  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }

  next();
});

if (fs.existsSync(frontendDir)) {
  app.use(express.static(frontendDir));
}

app.get("/api/config", (_request, response) => {
  response.json({
    linkedinConfigured: Boolean(
      process.env.LINKEDIN_CLIENT_ID &&
        process.env.LINKEDIN_CLIENT_SECRET &&
        process.env.LINKEDIN_REDIRECT_URI
    ),
    callbackUrl: process.env.LINKEDIN_REDIRECT_URI || null
  });
});

app.get("/api/session", (request, response) => {
  const { sessionId, state } = ensureState(request);
  response.setHeader("X-Session-Id", sessionId);
  response.json(state);
});

app.post("/api/demo/connect", (request, response) => {
  const { sessionId, state, store } = ensureState(request);
  const updated = createConnectedState(state, {
    mode: "demo",
    provider: "LinkedIn Demo",
    name: state.profile.name !== "Not connected" ? state.profile.name : "Aarav Mehta",
    email: "aarav@example.com",
    headline:
      state.profile.headline && state.profile.headline !== "Your LinkedIn-connected resume draft"
        ? state.profile.headline
        : "Data Analyst Candidate",
    profileUrl: "https://www.linkedin.com/in/demo-aarav-mehta"
  });
  store.sessions[sessionId] = updated;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(updated);
});

app.patch("/api/profile", (request, response) => {
  const { sessionId, state, store } = ensureState(request);
  const body = request.body || {};
  const profile = state.profile;
  const resume = state.resume || createEmptyResume();

  if (typeof body.name === "string" && body.name.trim()) {
    profile.name = body.name.trim();
    resume.name = body.name.trim();
  }

  if (typeof body.headline === "string" && body.headline.trim()) {
    profile.headline = body.headline.trim();
    resume.headline = body.headline.trim();
  }

  if (typeof body.targetRole === "string") {
    state.settings.targetRole = body.targetRole.trim();
  }

  if (typeof body.summary === "string" && body.summary.trim()) {
    state.settings.customSummary = body.summary.trim();
    resume.summary = body.summary.trim();
  }

  state.resume = resume;
  store.sessions[sessionId] = state;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(state);
});

app.patch("/api/settings", (request, response) => {
  const { sessionId, state, store } = ensureState(request);
  const body = request.body || {};

  if (body.providers && typeof body.providers === "object") {
    state.settings.providers = {
      linkedin: Boolean(body.providers.linkedin),
      issuers: Boolean(body.providers.issuers),
      email: Boolean(body.providers.email)
    };
  }

  if (typeof body.syncCadence === "string" && body.syncCadence.trim()) {
    state.settings.syncCadence = body.syncCadence.trim();
  }

  state.providers = buildProviders(state);
  store.sessions[sessionId] = state;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(state);
});

app.post("/api/feed/simulate", (request, response) => {
  const { sessionId, state, store } = ensureState(request);
  if (!state.connected) {
    response.status(400).json({ error: "Connect an account before simulating achievements." });
    return;
  }

  const entry = createSimulatedAchievement(state);
  state.feed.unshift(entry);
  state.metrics.pendingItems = state.feed.filter((item) => !item.syncedToResume).length;
  state.metrics.totalAchievements = state.feed.length;
  state.providers = buildProviders(state);
  store.sessions[sessionId] = state;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(state);
});

app.post("/api/sync/run", (request, response) => {
  const { sessionId, state, store } = ensureState(request);
  if (!state.connected) {
    response.status(400).json({ error: "No connected account found." });
    return;
  }

  const synced = runSync(state);
  store.sessions[sessionId] = synced;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(synced);
});

app.post("/api/auth/logout", (request, response) => {
  const { sessionId, store } = ensureState(request);
  const reset = createInitialState();
  store.sessions[sessionId] = reset;
  saveStore(store);
  response.setHeader("X-Session-Id", sessionId);
  response.json(reset);
});

app.get("/auth/linkedin/start", (request, response) => {
  if (
    !process.env.LINKEDIN_CLIENT_ID ||
    !process.env.LINKEDIN_CLIENT_SECRET ||
    !process.env.LINKEDIN_REDIRECT_URI
  ) {
    response.status(400).send("LinkedIn OAuth is not configured. Add credentials to .env first.");
    return;
  }

  const sessionId = getOrCreateSessionId(request);
  const returnTo = getReturnTo(request);
  const oauthState = crypto.randomBytes(16).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = sha256Base64Url(codeVerifier);
  oauthStates.set(oauthState, { codeVerifier, sessionId, returnTo });

  const authUrl = new URL("https://www.linkedin.com/oauth/v2/authorization");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", process.env.LINKEDIN_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", process.env.LINKEDIN_REDIRECT_URI);
  authUrl.searchParams.set("scope", "openid profile email");
  authUrl.searchParams.set("state", oauthState);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  response.redirect(authUrl.toString());
});

app.get("/auth/linkedin/callback", async (request, response) => {
  const code = request.query.code;
  const stateToken = request.query.state;
  const stored = typeof stateToken === "string" ? oauthStates.get(stateToken) : null;

  if (!code || !stored) {
    response.status(400).send("Invalid LinkedIn callback state.");
    return;
  }

  oauthStates.delete(stateToken);

  try {
    const tokenResponse = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: process.env.LINKEDIN_REDIRECT_URI,
        client_id: process.env.LINKEDIN_CLIENT_ID,
        client_secret: process.env.LINKEDIN_CLIENT_SECRET,
        code_verifier: stored.codeVerifier
      })
    });

    if (!tokenResponse.ok) {
      throw new Error(await tokenResponse.text());
    }

    const tokens = await tokenResponse.json();
    const profileResponse = await fetch("https://api.linkedin.com/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokens.access_token}` }
    });

    if (!profileResponse.ok) {
      throw new Error(await profileResponse.text());
    }

    const profile = await profileResponse.json();
    const store = readStore();
    const existing = store.sessions[stored.sessionId] || createInitialState();
    store.sessions[stored.sessionId] = createConnectedState(existing, {
      mode: "live",
      provider: "LinkedIn",
      name:
        [profile.given_name, profile.family_name].filter(Boolean).join(" ") ||
        profile.name ||
        "LinkedIn Member",
      email: profile.email || "Email unavailable",
      headline: existing.profile.headline || "LinkedIn-connected candidate",
      profileUrl: profile.profile || null
    });
    saveStore(store);

    const redirectUrl = new URL(stored.returnTo || getDefaultReturnTo());
    redirectUrl.searchParams.set("sessionId", stored.sessionId);
    redirectUrl.searchParams.set("linkedin", "connected");
    response.redirect(redirectUrl.toString());
  } catch (error) {
    const redirectUrl = new URL(stored.returnTo || getDefaultReturnTo());
    redirectUrl.searchParams.set("sessionId", stored.sessionId);
    redirectUrl.searchParams.set("linkedin", "failed");
    redirectUrl.searchParams.set("error", error.message.slice(0, 120));
    response.redirect(redirectUrl.toString());
  }
});

app.use((_request, response) => {
  if (fs.existsSync(path.join(frontendDir, "index.html"))) {
    response.sendFile(path.join(frontendDir, "index.html"));
    return;
  }

  response.status(404).send("Frontend not built yet.");
});

app.listen(port, () => {
  console.log(`Resume Relay running at http://localhost:${port}`);
});

function runSync(state) {
  const generatedBullets = [];
  const now = new Date().toISOString();

  state.feed.forEach((entry) => {
    if (entry.syncedToResume) {
      return;
    }

    const bullets = buildResumeBullets(entry, state.settings.targetRole);
    generatedBullets.push(...bullets);
    state.resume.achievements.unshift(...bullets);
    state.resume.skills = dedupe([...entry.skills, ...state.resume.skills]);
    entry.syncedToResume = true;
    entry.syncedAt = now;
  });

  state.lastGeneratedBullets = generatedBullets;
  state.lastSyncAt = now;
  state.metrics.lastSyncCount = generatedBullets.length;
  state.metrics.pendingItems = state.feed.filter((entry) => !entry.syncedToResume).length;
  state.metrics.totalAchievements = state.feed.length;
  state.resume.summary = buildSummary(state);
  state.syncHistory.unshift({
    id: crypto.randomUUID(),
    timestamp: now,
    itemsProcessed: generatedBullets.length,
    sourceMix: summarizeSources(state.feed),
    mode: state.mode
  });
  state.syncHistory = state.syncHistory.slice(0, 8);
  state.providers = buildProviders(state);
  return state;
}

function buildResumeBullets(entry, targetRole) {
  const bullets = [];
  const roleSuffix = targetRole ? ` for ${targetRole} applications` : "";

  bullets.push(
    `${entry.actionVerb} ${entry.title} via ${entry.source} and converted the milestone into a resume-ready achievement${roleSuffix}.`
  );

  if (entry.impact) {
    bullets.push(entry.impact);
  } else {
    bullets.push(
      `Demonstrated practical ability in ${entry.skills.slice(0, 3).join(", ")} through a newly synced achievement.`
    );
  }

  return bullets;
}

function createConnectedState(existingState, profileInput) {
  const next = clone(existingState);
  next.connected = true;
  next.mode = profileInput.mode;
  next.profile.provider = profileInput.provider;
  next.profile.name = profileInput.name;
  next.profile.email = profileInput.email;
  next.profile.headline = profileInput.headline;
  next.profile.profileUrl = profileInput.profileUrl || null;
  next.resume.name = profileInput.name;
  next.resume.headline = profileInput.headline;
  next.feed = seedFeed(next.feed, profileInput.mode);
  next.metrics.totalAchievements = next.feed.length;
  next.metrics.pendingItems = next.feed.filter((entry) => !entry.syncedToResume).length;
  next.resume.summary = buildSummary(next);
  next.providers = buildProviders(next);
  return next;
}

function createInitialState() {
  const state = {
    connected: false,
    mode: "disconnected",
    profile: {
      provider: "LinkedIn",
      name: "Not connected",
      email: "No account linked",
      headline: "Your LinkedIn-connected resume draft",
      profileUrl: null
    },
    settings: {
      targetRole: "Product Analyst",
      syncCadence: "Daily",
      customSummary: "",
      providers: {
        linkedin: true,
        issuers: true,
        email: false
      }
    },
    providers: [],
    feed: [],
    syncHistory: [],
    lastGeneratedBullets: [],
    lastSyncAt: null,
    metrics: {
      totalAchievements: 0,
      pendingItems: 0,
      lastSyncCount: 0
    },
    resume: createEmptyResume()
  };
  state.providers = buildProviders(state);
  return state;
}

function createEmptyResume() {
  return {
    name: "Your Name",
    headline: "Your LinkedIn-connected resume draft",
    summary:
      "Connect LinkedIn and achievement issuers to keep this resume current automatically.",
    achievements: [
      "Resume bullets will appear here after the sync engine processes a new achievement."
    ],
    skills: ["Continuous learning", "Automation", "Career growth"]
  };
}

function buildProviders(state) {
  const pending = state.feed.filter((entry) => !entry.syncedToResume).length;
  return [
    {
      name: "LinkedIn",
      status: state.connected ? "Connected" : "Awaiting OAuth",
      detail: state.connected
        ? "Identity is linked and ready for sync jobs."
        : "Use official OAuth to link the user's LinkedIn account."
    },
    {
      name: "Issuer Connectors",
      status: state.settings.providers.issuers ? "Enabled" : "Disabled",
      detail:
        "Coursera, Google, and Microsoft Learn connectors widen automatic coverage beyond LinkedIn alone."
    },
    {
      name: "Sync Worker",
      status: state.connected ? `${pending} pending` : "Idle",
      detail: `Configured for ${state.settings.syncCadence.toLowerCase()} refreshes and structured resume updates.`
    }
  ];
}

function seedFeed(existingFeed, mode) {
  if (existingFeed.length) {
    return existingFeed;
  }

  const now = Date.now();
  return [
    {
      id: crypto.randomUUID(),
      source: mode === "live" ? "LinkedIn connected profile" : "LinkedIn post mirror",
      kind: "Certificate",
      title: "Google Data Analytics Professional Certificate",
      description:
        "Detected a new certificate announcement and paired it with project context mentioning SQL, Tableau, and dashboard work.",
      impact:
        "Improved reporting speed by 30% in a capstone dashboard scenario and reflected that outcome in the resume draft.",
      skills: ["SQL", "Tableau", "Dashboarding", "Data analysis"],
      actionVerb: "Earned",
      timestamp: new Date(now - 1000 * 60 * 60 * 5).toISOString(),
      syncedToResume: false,
      syncedAt: null
    },
    {
      id: crypto.randomUUID(),
      source: "Coursera connector",
      kind: "Course completion",
      title: "Advanced Data Visualization project badge",
      description:
        "New badge arrived from an issuer connector, which is more reliable for automation than scraping LinkedIn activity.",
      impact: "",
      skills: ["Storytelling", "Visualization", "Communication"],
      actionVerb: "Completed",
      timestamp: new Date(now - 1000 * 60 * 60 * 30).toISOString(),
      syncedToResume: false,
      syncedAt: null
    }
  ];
}

function createSimulatedAchievement(state) {
  const templates = [
    {
      source: "LinkedIn achievement post",
      kind: "Award",
      title: "Campus innovation award finalist",
      description:
        "A new career milestone was detected from the connected profile and matched against the target role.",
      impact:
        "Positioned the candidate with stronger proof of initiative and cross-functional communication for early-career hiring.",
      skills: ["Leadership", "Communication", "Initiative"],
      actionVerb: "Won"
    },
    {
      source: "Google certificate connector",
      kind: "Certificate",
      title: "Google Project Management Certificate",
      description:
        "A new issuer-side certificate arrived without the user needing to paste any link manually.",
      impact: "",
      skills: ["Project management", "Stakeholder alignment", "Planning"],
      actionVerb: "Earned"
    },
    {
      source: "Microsoft Learn connector",
      kind: "Badge",
      title: "Power BI dashboarding badge",
      description:
        "The worker detected a fresh technical badge and prepared role-specific bullet points automatically.",
      impact:
        "Expanded analytics credibility with dashboarding evidence that can be reused in internship and analyst resumes.",
      skills: ["Power BI", "Dashboarding", "Data storytelling"],
      actionVerb: "Completed"
    }
  ];

  const template = templates[state.feed.length % templates.length];
  return {
    id: crypto.randomUUID(),
    source: template.source,
    kind: template.kind,
    title: template.title,
    description: template.description,
    impact: template.impact,
    skills: template.skills,
    actionVerb: template.actionVerb,
    timestamp: new Date().toISOString(),
    syncedToResume: false,
    syncedAt: null
  };
}

function buildSummary(state) {
  if (state.settings.customSummary) {
    return state.settings.customSummary;
  }

  const targetRole = state.settings.targetRole ? ` for ${state.settings.targetRole}` : "";
  const skills = state.resume.skills.slice(0, 5).join(", ");
  return `Auto-maintained resume${targetRole} built from connected achievement sources. Latest strengths include ${skills}.`;
}

function summarizeSources(feed) {
  const sourceCounts = {};
  feed.forEach((entry) => {
    sourceCounts[entry.source] = (sourceCounts[entry.source] || 0) + 1;
  });
  return Object.entries(sourceCounts)
    .map(([name, count]) => `${name} (${count})`)
    .join(", ");
}

function ensureState(request) {
  const sessionId = getOrCreateSessionId(request);
  const store = readStore();
  if (!store.sessions[sessionId]) {
    store.sessions[sessionId] = createInitialState();
    saveStore(store);
  }
  return { sessionId, store, state: store.sessions[sessionId] };
}

function getOrCreateSessionId(request) {
  return getSessionId(request) || crypto.randomUUID();
}

function getSessionId(request) {
  const headerValue = request.get("X-Session-Id");
  if (headerValue) {
    return headerValue;
  }

  if (typeof request.query.sessionId === "string" && request.query.sessionId) {
    return request.query.sessionId;
  }

  return null;
}

function getReturnTo(request) {
  if (typeof request.query.returnTo === "string" && request.query.returnTo) {
    return request.query.returnTo;
  }

  return getDefaultReturnTo();
}

function getDefaultReturnTo() {
  if (process.env.FRONTEND_ORIGIN) {
    return process.env.FRONTEND_ORIGIN;
  }

  return `http://localhost:${port}`;
}

function readStore() {
  ensureDataFile();
  return JSON.parse(fs.readFileSync(dataFile, "utf8"));
}

function saveStore(store) {
  ensureDataFile();
  fs.writeFileSync(dataFile, JSON.stringify(store, null, 2));
}

function ensureDataFile() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!fs.existsSync(dataFile)) {
    fs.writeFileSync(dataFile, JSON.stringify({ sessions: {} }, null, 2));
  }
}

function dedupe(items) {
  return [...new Set(items)];
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sha256Base64Url(value) {
  return crypto.createHash("sha256").update(value).digest("base64url");
}

function loadEnvFile() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) {
    return;
  }

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  lines.forEach((line) => {
    if (!line || line.trim().startsWith("#")) {
      return;
    }

    const separator = line.indexOf("=");
    if (separator === -1) {
      return;
    }

    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (!process.env[key]) {
      process.env[key] = value;
    }
  });
}
