// Firebase Cloud Firestore (via the Admin SDK, server-side only).
//
// Credentials, first match wins:
//   FIREBASE_SERVICE_ACCOUNT       the service-account JSON itself (one line), or a path to the file
//   GOOGLE_APPLICATION_CREDENTIALS path to the service-account JSON file
// For local development without a Firebase project, set FIRESTORE_EMULATOR_HOST
// (e.g. 127.0.0.1:8080) and FIREBASE_PROJECT_ID.
//
// Collections (all top-level, so only automatic single-field indexes are needed):
//   users/{id}               username, usernameLower, name, email, passwordHash, createdAt
//   usernames/{lowercase}    { userId }                     -> enforces unique usernames
//   sessions/{sha256}        { userId, expiresAt }
//   funds/{id}               name, code, quota, frequency, startDate, targetDate, createdAt
//   fundCodes/{lowercase}    { fundId }                     -> enforces unique join codes
//   memberships/{fund_user}  { fundId, userId, role, joinedAt }
//   contributions/{id}       { fundId, userId, recordedBy, amount, createdAt }
//   bans/{fund_user}         { fundId, userId }             -> removed members can't rejoin
import { cert, getApps, initializeApp, applicationDefault, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { existsSync, readFileSync } from "node:fs";

function credential() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (raw) {
    const json = raw.startsWith("{") ? raw : readFileSync(raw, "utf8");
    return cert(JSON.parse(json));
  }
  return applicationDefault();
}

function init(): App {
  if (getApps()[0]) return getApps()[0]!;
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    return initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || "tarag-local" });
  }
  const hasCreds =
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    (process.env.GOOGLE_APPLICATION_CREDENTIALS && existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS));
  if (!hasCreds) {
    throw new Error(
      "Firebase isn't configured. Set FIREBASE_SERVICE_ACCOUNT (service-account JSON or path) in .env — see readme.md.",
    );
  }
  return initializeApp({ credential: credential() });
}

export const db: Firestore = getFirestore(init());
db.settings({ ignoreUndefinedProperties: true });

export const users = db.collection("users");
export const usernames = db.collection("usernames");
export const sessions = db.collection("sessions");
export const funds = db.collection("funds");
export const fundCodes = db.collection("fundCodes");
export const memberships = db.collection("memberships");
export const contributions = db.collection("contributions");
export const bans = db.collection("bans");

/** Doc id for a (fund, user) pair in `memberships` / `bans`. */
export const pairId = (fundId: string, userId: string) => `${fundId}_${userId}`;

export const nowISO = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
