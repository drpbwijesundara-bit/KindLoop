-- Grove (Netlify Unwrapped 2026) — Initial PostgreSQL Schema
-- Compatible with Netlify Database (managed Postgres) and local PGlite.
-- Uses closure table + recursive CTEs (no ltree extension required).

CREATE TABLE IF NOT EXISTS _schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  public_code TEXT NOT NULL UNIQUE,
  parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
  root_id UUID,
  generation INTEGER NOT NULL DEFAULT 1 CHECK (generation >= 1),
  recovery_key_hash TEXT NOT NULL,
  recovery_key_digest TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ghost')),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  token_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  activated_at TIMESTAMPTZ
);

-- Private profile table: strictly separated from public/tree/stats/demo queries.
-- Only the authenticated owner's /api/account endpoint may read or update it.
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tree_closure (
  ancestor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  descendant_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  depth INTEGER NOT NULL CHECK (depth >= 0),
  PRIMARY KEY (ancestor_id, descendant_id)
);

CREATE TABLE IF NOT EXISTS seeds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  giver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed_code TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'redeemed', 'expired')),
  redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_id UUID NOT NULL UNIQUE REFERENCES seeds(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_new_user BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS full_circle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  giver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed_id UUID NOT NULL REFERENCES seeds(id) ON DELETE CASCADE,
  hops INTEGER NOT NULL CHECK (hops >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('full_circle', 'seed_redeemed', 'branch_activated')),
  hops INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);

-- Indexes for descendant lookups, seed lookups, email lookups, and time-series queries
CREATE INDEX IF NOT EXISTS idx_users_parent_id ON users(parent_id);
CREATE INDEX IF NOT EXISTS idx_users_root_id ON users(root_id);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_users_public_code ON users(public_code);
CREATE INDEX IF NOT EXISTS idx_users_recovery_digest ON users(recovery_key_digest) WHERE recovery_key_digest IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_is_demo ON users(is_demo) WHERE is_demo = true;

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(email_normalized);

CREATE INDEX IF NOT EXISTS idx_tree_closure_ancestor_depth ON tree_closure(ancestor_id, depth);
CREATE INDEX IF NOT EXISTS idx_tree_closure_descendant_depth ON tree_closure(descendant_id, depth);

CREATE INDEX IF NOT EXISTS idx_seeds_code ON seeds(seed_code);
CREATE INDEX IF NOT EXISTS idx_seeds_giver_status ON seeds(giver_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_redemptions_receiver ON redemptions(receiver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_redemptions_created_at ON redemptions(created_at);

CREATE INDEX IF NOT EXISTS idx_full_circle_receiver ON full_circle_events(receiver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_full_circle_created_at ON full_circle_events(created_at);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
