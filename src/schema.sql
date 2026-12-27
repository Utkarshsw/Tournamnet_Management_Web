CREATE TABLE IF NOT EXISTS users (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only a hash of each session token is stored, so a copy of this table can't be used to sign in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS tournaments (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organiser_id INTEGER NOT NULL REFERENCES users(id),
  name         TEXT NOT NULL,
  sport        TEXT NOT NULL,
  format       TEXT NOT NULL CHECK (format IN ('knockout', 'league')),
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'finished', 'cancelled')),
  -- Date and time as written on the venue's own clock, e.g. 2027-03-14T09:30
  starts_at    TEXT NOT NULL,
  venue        TEXT NOT NULL,
  city         TEXT NOT NULL,
  lat          DOUBLE PRECISION,
  lng          DOUBLE PRECISION,
  max_teams    INTEGER NOT NULL CHECK (max_teams BETWEEN 2 AND 64),
  team_size    INTEGER NOT NULL CHECK (team_size BETWEEN 1 AND 30),
  entry_fee    TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tournaments_starts_at ON tournaments (starts_at);

CREATE TABLE IF NOT EXISTS teams (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  -- Empty when the organiser added the team by hand
  captain_id    INTEGER REFERENCES users(id),
  name          TEXT NOT NULL,
  join_code     TEXT NOT NULL UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS teams_name ON teams (tournament_id, lower(name));

CREATE TABLE IF NOT EXISTS players (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  -- Empty for players the organiser added by hand
  user_id       INTEGER REFERENCES users(id),
  name          TEXT NOT NULL,
  ticket_code   TEXT NOT NULL UNIQUE,
  checked_in_at TIMESTAMPTZ,
  UNIQUE (tournament_id, user_id)
);
CREATE INDEX IF NOT EXISTS players_team ON players (team_id);

CREATE TABLE IF NOT EXISTS matches (
  id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round         INTEGER NOT NULL,
  slot          INTEGER NOT NULL,
  home_id       INTEGER REFERENCES teams(id),
  away_id       INTEGER REFERENCES teams(id),
  home_score    INTEGER CHECK (home_score BETWEEN 0 AND 9999),
  away_score    INTEGER CHECK (away_score BETWEEN 0 AND 9999),
  winner_id     INTEGER REFERENCES teams(id),
  is_bye        BOOLEAN NOT NULL DEFAULT false,
  court         TEXT NOT NULL DEFAULT '',
  time          TEXT NOT NULL DEFAULT '',
  UNIQUE (tournament_id, round, slot)
);
