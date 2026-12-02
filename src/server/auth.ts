// Accounts and sessions: sign up, log in, log out, "who am I".
// Passwords are hashed with Bun.password (argon2id). The session lives in an
// HttpOnly cookie, so page scripts can never read it.
import type { User } from "../lib/fundTypes";
import { db } from "./db";
import { fail, ok, readJson, route, type ApiRequest } from "./http";

const COOKIE = "tarag_session";
const SESSION_DAYS = 30;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

const sha256 = (s: string) => new Bun.CryptoHasher("sha256").update(s).digest("hex");

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Buffer.from(bytes).toString("base64url");
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function sessionCookie(token: string, maxAgeSeconds: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

const findSession = db.query<User & { expires_at: number }, [string]>(`
  SELECT u.id, u.username, u.name, u.email, s.expires_at
  FROM sessions s JOIN users u ON u.id = s.user_id
  WHERE s.token_hash = ?
`);

export function getSessionUser(req: Request): User | null {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const row = findSession.get(sha256(token));
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.run("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
    return null;
  }
  const { expires_at: _expires, ...user } = row;
  return user;
}

function startSession(userId: number): string {
  db.run("DELETE FROM sessions WHERE expires_at < ?", [Date.now()]);
  const token = newToken();
  db.run("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)", [
    sha256(token),
    userId,
    Date.now() + SESSION_MS,
  ]);
  return sessionCookie(token, SESSION_DAYS * 24 * 60 * 60);
}

/** Like `route`, but the request must come from a signed-in user. */
export const authed = (handler: (req: ApiRequest, user: User) => Response | Promise<Response>) =>
  route((req) => {
    const user = getSessionUser(req);
    if (!user) fail(401, "Please log in again.");
    return handler(req, user!);
  });

// ---------- validation ----------

const USERNAME = /^[a-zA-Z0-9_.]{3,24}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// ---------- brute-force guard: 10 failed logins per username per 15 minutes ----------

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const failures = new Map<string, { count: number; since: number }>();

function tooManyFailures(username: string): boolean {
  const f = failures.get(username);
  if (!f) return false;
  if (Date.now() - f.since > WINDOW_MS) {
    failures.delete(username);
    return false;
  }
  return f.count >= MAX_FAILS;
}

function recordFailure(username: string) {
  const f = failures.get(username);
  if (!f || Date.now() - f.since > WINDOW_MS) failures.set(username, { count: 1, since: Date.now() });
  else f.count++;
}

// Verifying against a dummy hash when the username doesn't exist keeps both cases equally slow.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= Bun.password.hash("not-a-real-password"));

// ---------- handlers ----------

export const signup = route(async (req) => {
  const body = await readJson(req);
  const name = str(body.name);
  const username = str(body.username);
  const email = str(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name || name.length > 60) fail(400, "Enter your name (up to 60 characters).");
  if (!USERNAME.test(username)) fail(400, "Usernames are 3–24 letters, numbers, dots or underscores.");
  if (!EMAIL.test(email) || email.length > 120) fail(400, "Enter a valid email address.");
  if (password.length < 8 || password.length > 200) fail(400, "Passwords need at least 8 characters.");

  if (db.query("SELECT 1 FROM users WHERE username = ?").get(username)) fail(409, "That username is taken.");

  const hash = await Bun.password.hash(password);
  const user = db
    .query<User, [string, string, string, string]>(
      "INSERT INTO users (username, name, email, password_hash) VALUES (?, ?, ?, ?) RETURNING id, username, name, email",
    )
    .get(username, name, email, hash)!;

  return ok({ user }, { status: 201, headers: { "Set-Cookie": startSession(user.id) } });
});

export const login = route(async (req) => {
  const body = await readJson(req);
  const username = str(body.username);
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) fail(400, "Please enter your username and password.");

  const key = username.toLowerCase();
  if (tooManyFailures(key)) fail(429, "Too many tries. Please wait 15 minutes and try again.");

  const row = db
    .query<User & { password_hash: string }, [string]>(
      "SELECT id, username, name, email, password_hash FROM users WHERE username = ?",
    )
    .get(username);

  const valid = await Bun.password.verify(password, row?.password_hash ?? (await getDummyHash()));
  if (!row || !valid) {
    recordFailure(key);
    fail(401, "Wrong username or password.");
  }
  failures.delete(key);

  const { password_hash: _hash, ...user } = row!;
  return ok({ user }, { headers: { "Set-Cookie": startSession(user.id) } });
});

export const logout = route((req) => {
  const token = readCookie(req, COOKIE);
  if (token) db.run("DELETE FROM sessions WHERE token_hash = ?", [sha256(token)]);
  return ok({ ok: true }, { headers: { "Set-Cookie": sessionCookie("", 0) } });
});

export const me = route((req) => {
  const user = getSessionUser(req);
  if (!user) fail(401, "Not logged in.");
  return ok({ user });
});
