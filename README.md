# Resume Relay

Resume Relay is a deployable MVP for automatically keeping a resume current from connected achievement sources such as LinkedIn posts, certificates, and issuer badges.

## What it does

- lets a user connect LinkedIn once
- keeps a per-user backend session
- stores profile settings, resume state, achievements, and sync history in Supabase Postgres
- turns incoming achievements into resume-ready bullet points
- supports demo mode for testing without live LinkedIn credentials
- exports the generated resume as text and supports print/PDF

## Architecture

### Frontend

- folder: `frontend/`
- intended host: Vercel
- talks to the backend through the API base defined in `frontend/config.js`
- uses a stored `sessionId` and sends it as `X-Session-Id` for split-domain deployments

### Backend

- entrypoint: `server.js`
- runtime: Node.js + Express
- intended host: Render or another free Node host
- handles LinkedIn OAuth, session state, sync logic, and Supabase persistence

### Database

- provider: Supabase Postgres
- driver: `pg`
- migration file: `supabase/migrations/202604020001_resume_relay.sql`

## Database tables

The backend creates and uses these tables:

- `app_users`
- `app_user_settings`
- `app_resume_state`
- `app_achievements`
- `app_sync_history`
- `app_sessions`

These support proper per-user storage instead of a single shared local state file.

## Repo structure

- `frontend/`: deployable static frontend
- `server.js`: backend API and LinkedIn OAuth flow
- `supabase/migrations/`: SQL schema for the app
- `render.yaml`: starter backend deploy config for Render
- `.env.example`: required environment variables
- `data/store.json`: local fallback storage used only when a DB connection is not configured

## Environment variables

Set these in local `.env` and in your backend host:

- `PORT`
- `FRONTEND_ORIGIN`
- `LINKEDIN_CLIENT_ID`
- `LINKEDIN_CLIENT_SECRET`
- `LINKEDIN_REDIRECT_URI`
- `SUPABASE_PROJECT_REF`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_DB_URL`

Use `.env.example` as the template.

## Local development

1. Install dependencies:

   `npm install`

2. Create `.env` from `.env.example`

3. Start the backend:

   `npm start`

4. Open:

   `http://localhost:3000`

## Deployment

### Frontend on Vercel

- import the repo into Vercel
- set the root directory to `frontend`
- update `frontend/config.js` to point to the deployed backend URL

### Backend on Render

- deploy the root project as a Node web service
- use `npm install` as the build command
- use `npm start` as the start command
- add all env vars from `.env.example`
- set `FRONTEND_ORIGIN` to your Vercel app URL
- set `LINKEDIN_REDIRECT_URI` to:

  `https://your-backend-domain/auth/linkedin/callback`

## LinkedIn OAuth notes

- the app uses official LinkedIn OAuth/OpenID Connect entry points
- full automatic ingestion of all LinkedIn achievement activity is still limited by LinkedIn product access
- the practical product strategy is LinkedIn sign-in plus direct issuer connectors

## Supabase status

This project has already been tested against a Supabase Postgres instance, and the backend successfully:

- connected to the database
- created the required tables
- stored per-user session data
- stored achievements and sync history

## Security note

If any database password or secret was pasted into chat or local config during setup, rotate it after configuration is complete.
