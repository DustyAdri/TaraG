// SQLite database (built into Bun, no extra install). One file: data/tarag.db,
// or the path in TARAG_DB (use ":memory:" for a throwaway database).
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const path = process.env.TARAG_DB || "data/tarag.db";
if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });

export const db = new Database(path, { create: true, strict: true });

db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  -- Only a SHA-256 of each session token is stored, so a leaked database can't be used to sign in.
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS funds (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL,
    code        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    quota       INTEGER NOT NULL CHECK (quota > 0),
    frequency   TEXT NOT NULL CHECK (frequency IN ('Weekly', 'Monthly')),
    start_date  TEXT NOT NULL,
    target_date TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );

  CREATE TABLE IF NOT EXISTS members (
    fund_id   INTEGER NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role      TEXT NOT NULL CHECK (role IN ('Owner', 'Admin', 'Treasurer', 'Member')),
    joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
    PRIMARY KEY (fund_id, user_id)
  );

  -- Contributions stay after a member leaves or is removed: that money was still paid in.
  CREATE TABLE IF NOT EXISTS contributions (
    id          INTEGER PRIMARY KEY,
    fund_id     INTEGER NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    recorded_by INTEGER NOT NULL REFERENCES users(id),
    amount      INTEGER NOT NULL CHECK (amount > 0),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS contributions_by_fund ON contributions(fund_id, created_at);

  -- People removed by an Owner/Admin can't rejoin with the same code.
  CREATE TABLE IF NOT EXISTS fund_bans (
    fund_id INTEGER NOT NULL REFERENCES funds(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (fund_id, user_id)
  );
`);
