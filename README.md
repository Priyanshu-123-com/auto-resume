# Resume Relay

Resume Relay is a deployable MVP for automatically keeping a resume current from connected achievement sources.

## Repo shape

- `frontend/`: static frontend intended for Vercel
- `server.js`: Node backend intended for a free host such as Render
- `render.yaml`: starter config for Render
- `data/store.json`: local persistence during development

## MVP features

- LinkedIn OAuth entry points for real account connection
- demo mode so the product can be tested without live credentials
- persistent local storage for local development
- editable profile and resume preferences
- simulated incoming achievements for end-to-end demos
- sync worker that converts feed items into resume bullets
- sync history, source status, and resume export
- split-domain session handling using `X-Session-Id`, which is friendlier for Vercel + external backend hosting than same-site cookies

## Deploy plan

### Frontend

- Create a Vercel project from the `frontend/` directory
- Update `frontend/config.js` to point at the deployed backend URL

### Backend

- Deploy the root project on Render free tier or a similar free Node host
- Add environment variables from `.env.example`
- Set `FRONTEND_ORIGIN` to the Vercel domain
- Set `LINKEDIN_REDIRECT_URI` to `https://your-backend-domain/auth/linkedin/callback`

## Why this stack

This product should use:

- OAuth / OpenID Connect for account linking
- official LinkedIn APIs where permitted
- issuer connectors like Coursera, Google, or Microsoft Learn
- backend sync workers and webhooks/polling when available

MCP is not the right mechanism for linking user accounts.

## Run locally

1. Install dependencies:

   `npm install`

2. Optional: create `.env` from `.env.example` for real LinkedIn OAuth.

3. Start the app:

   `npm start`

4. Open:

   `http://localhost:3000`

## Current limitation

The product architecture is MVP-ready, but real production-grade auto-ingestion from LinkedIn is still constrained by LinkedIn API product access. For broad coverage, combine LinkedIn sign-in with direct issuer connectors and notification-based ingestion.
