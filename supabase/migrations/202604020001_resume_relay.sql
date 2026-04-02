create table if not exists app_users (
  id uuid primary key,
  provider text not null,
  linkedin_sub text unique,
  email text not null,
  name text not null,
  headline text not null,
  profile_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists app_user_settings (
  user_id uuid primary key references app_users(id) on delete cascade,
  target_role text not null,
  sync_cadence text not null,
  custom_summary text not null default '',
  providers_json jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists app_resume_state (
  user_id uuid primary key references app_users(id) on delete cascade,
  name text not null,
  headline text not null,
  summary text not null,
  achievements jsonb not null,
  skills jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists app_achievements (
  id uuid primary key,
  user_id uuid not null references app_users(id) on delete cascade,
  source text not null,
  kind text not null,
  title text not null,
  description text not null,
  impact text not null default '',
  skills jsonb not null,
  action_verb text not null,
  event_timestamp timestamptz not null,
  synced_to_resume boolean not null default false,
  synced_at timestamptz
);

create index if not exists app_achievements_user_id_idx on app_achievements(user_id);

create table if not exists app_sync_history (
  id uuid primary key,
  user_id uuid not null references app_users(id) on delete cascade,
  run_at timestamptz not null,
  items_processed integer not null,
  source_mix text not null,
  mode text not null
);

create index if not exists app_sync_history_user_id_idx on app_sync_history(user_id);

create table if not exists app_sessions (
  session_id text primary key,
  user_id uuid references app_users(id) on delete set null,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
