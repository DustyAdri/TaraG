// Sinking funds: create, join, view, contribute, and the Owner/Admin tools.
// Every handler checks membership; people outside a fund get a 404 for it.
// Stored in Firestore (see db.ts for the collection layout).
import { toISO } from "../lib/format";
import {
  assignableRoles,
  canKick,
  canManage,
  canRecordForOthers,
  FREQUENCIES,
  ROLES,
  type Contribution,
  type Frequency,
  type FundDetail,
  type FundMember,
  type FundSummary,
  type Role,
} from "../lib/fundTypes";
import { isValidISODate, upcomingPaymentDates } from "../lib/schedule";
import { authed } from "./auth";
import { bans, contributions, db, fundCodes, funds, memberships, nowISO, pairId, users } from "./db";
import { fail, idParam, ok, readJson } from "./http";

const MAX_AMOUNT = 100_000_000;
const MAX_MEMBERS = 50;
const MAX_FUNDS_PER_USER = 50;

interface FundRow {
  id: string;
  name: string;
  code: string;
  quota: number;
  frequency: Frequency;
  start_date: string;
  target_date: string;
}

interface ContributionRow {
  id: string;
  userId: string;
  recordedBy: string;
  amount: number;
  createdAt: string;
}

const today = () => toISO(new Date());
const sum = (rows: { amount: number }[]) => rows.reduce((t, r) => t + r.amount, 0);

// ---------- reads ----------

async function fundById(id: string): Promise<FundRow | null> {
  const d = await funds.doc(id).get();
  if (!d.exists) return null;
  const f = d.data()!;
  return { id: d.id, name: f.name, code: f.code, quota: f.quota, frequency: f.frequency, start_date: f.startDate, target_date: f.targetDate };
}

async function roleOf(fundId: string, userId: string): Promise<Role | null> {
  const d = await memberships.doc(pairId(fundId, userId)).get();
  return d.exists ? (d.data()!.role as Role) : null;
}

const fundMembers = async (fundId: string) =>
  (await memberships.where("fundId", "==", fundId).get()).docs.map((d) => d.data() as { userId: string; role: Role });

async function fundContributions(fundId: string): Promise<ContributionRow[]> {
  const snap = await contributions.where("fundId", "==", fundId).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<ContributionRow, "id">) }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

async function membershipCount(userId: string): Promise<number> {
  return (await memberships.where("userId", "==", userId).count().get()).data().count;
}

/** The fund plus the user's role in it, or a 404 when they aren't a member. */
async function loadMembership(fundId: string, userId: string): Promise<{ fund: FundRow; role: Role }> {
  const [fund, role] = await Promise.all([fundById(fundId), roleOf(fundId, userId)]);
  if (!fund || !role) fail(404, "We couldn't find that fund.");
  return { fund: fund!, role: role! };
}

function summarize(fund: FundRow, userId: string, role: Role, rows: ContributionRow[], count: number): FundSummary {
  const contributed = sum(rows);
  const yourContributed = sum(rows.filter((r) => r.userId === userId));
  // The group quota is split evenly between the current members.
  const yourQuota = Math.ceil(fund.quota / Math.max(1, count));
  const upcoming = upcomingPaymentDates(fund.start_date, fund.frequency, fund.target_date, today());
  const yourRemaining = Math.max(0, yourQuota - yourContributed);

  return {
    id: fund.id,
    name: fund.name,
    code: fund.code,
    quota: fund.quota,
    contributed,
    frequency: fund.frequency,
    startDate: fund.start_date,
    targetDate: fund.target_date,
    nextContribution: upcoming[0] ?? null,
    paymentsLeft: upcoming.length,
    memberCount: count,
    role,
    yourQuota,
    yourContributed,
    yourPerPayment: upcoming.length ? Math.ceil(yourRemaining / upcoming.length) : yourRemaining,
  };
}

// ---------- validation ----------

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function amountField(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > MAX_AMOUNT) {
    fail(400, `${label} must be a whole number of pesos between 1 and ${MAX_AMOUNT.toLocaleString("en-PH")}.`);
  }
  return v as number;
}

function targetDateField(v: unknown, startDate: string): string {
  if (!isValidISODate(v)) fail(400, "Pick a valid target date.");
  const target = v as string;
  if (target <= today()) fail(400, "The target date has to be in the future.");
  if (target <= startDate) fail(400, "The target date has to be after the first contribution date.");
  const limit = toISO(new Date(new Date().getFullYear() + 20, 0, 1));
  if (target > limit) fail(400, "Pick a target date within the next 20 years.");
  return target;
}

// Codes look like "B7WXeY". Lookalike characters (0/O, 1/l/I) are left out; matching ignores case.
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
}

/** Deletes every doc matching a query, in batches. */
async function deleteWhere(query: FirebaseFirestore.Query) {
  for (;;) {
    const snap = await query.limit(400).get();
    if (snap.empty) return;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// ---------- handlers ----------

export const listFunds = authed(async (_req, user) => {
  const mine = (await memberships.where("userId", "==", user.id).get()).docs.map((d) => d.data() as { fundId: string; role: Role });
  const list = await Promise.all(
    mine.map(async ({ fundId, role }) => {
      const [fund, rows, members] = await Promise.all([fundById(fundId), fundContributions(fundId), fundMembers(fundId)]);
      return fund ? summarize(fund, user.id, role, rows, members.length) : null;
    }),
  );
  const result = list.filter((f): f is FundSummary => f !== null);
  result.sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.id.localeCompare(b.id));
  return ok({ funds: result });
});

export const createFund = authed(async (req, user) => {
  const body = await readJson(req);
  const name = str(body.name);
  if (!name || name.length > 40) fail(400, "Give the fund a name (up to 40 characters).");
  const quota = amountField(body.quota, "The group quota");
  const frequency = body.frequency as Frequency;
  if (!FREQUENCIES.includes(frequency)) fail(400, "Pick weekly or monthly contributions.");
  if (!isValidISODate(body.startDate)) fail(400, "Pick a valid first contribution date.");
  const startDate = body.startDate as string;
  const targetDate = targetDateField(body.targetDate, startDate);

  if ((await membershipCount(user.id)) >= MAX_FUNDS_PER_USER) fail(400, `You can be in up to ${MAX_FUNDS_PER_USER} funds.`);

  const fundRef = funds.doc();
  // The fundCodes doc is the uniqueness lock for join codes; retry on the rare collision.
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode();
    const codeRef = fundCodes.doc(code.toLowerCase());
    const created = await db.runTransaction(async (tx) => {
      if ((await tx.get(codeRef)).exists) return false;
      const now = nowISO();
      tx.create(codeRef, { fundId: fundRef.id });
      tx.create(fundRef, { name, code, quota, frequency, startDate, targetDate, createdAt: now });
      tx.create(memberships.doc(pairId(fundRef.id, user.id)), { fundId: fundRef.id, userId: user.id, role: "Owner", joinedAt: now });
      return true;
    });
    if (created) return ok({ id: fundRef.id }, { status: 201 });
  }
  throw new Error("Couldn't generate a unique fund code.");
});

export const joinFund = authed(async (req, user) => {
  const body = await readJson(req);
  const code = str(body.code);
  if (!code) fail(400, "Enter the group code.");
  if (code.length > 32) fail(404, "No fund has that code. Check it with your group's admin.");

  const codeDoc = await fundCodes.doc(code.toLowerCase()).get();
  if (!codeDoc.exists) fail(404, "No fund has that code. Check it with your group's admin.");
  const fundId = codeDoc.data()!.fundId as string;

  const memberRef = memberships.doc(pairId(fundId, user.id));
  if ((await memberRef.get()).exists) return ok({ id: fundId }); // already in it
  if ((await bans.doc(pairId(fundId, user.id)).get()).exists) {
    fail(403, "You were removed from this fund, so you can't rejoin it.");
  }
  if ((await membershipCount(user.id)) >= MAX_FUNDS_PER_USER) fail(400, `You can be in up to ${MAX_FUNDS_PER_USER} funds.`);

  const full = (await fundMembers(fundId)).length >= MAX_MEMBERS;
  if (full) fail(400, `This fund is full (${MAX_MEMBERS} members).`);

  await memberRef.create({ fundId, userId: user.id, role: "Member", joinedAt: nowISO() }).catch((e) => {
    if (e?.code === 6) return; // ALREADY_EXISTS: a double-click joined us first
    throw e;
  });
  return ok({ id: fundId }, { status: 201 });
});

export const getFund = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  const [rows, memberRows] = await Promise.all([fundContributions(fund.id), fundMembers(fund.id)]);

  // Contributors may have left, so look up everyone who appears in either list.
  const ids = [...new Set([...memberRows.map((m) => m.userId), ...rows.flatMap((r) => [r.userId, r.recordedBy])])];
  const userDocs = await db.getAll(...ids.map((id) => users.doc(id)));
  const people = new Map(userDocs.filter((d) => d.exists).map((d) => [d.id, d.data()!]));

  const members: FundMember[] = memberRows
    .filter((m) => people.has(m.userId))
    .map((m) => ({
      userId: m.userId,
      name: people.get(m.userId)!.name,
      username: people.get(m.userId)!.username,
      role: m.role,
      contributed: sum(rows.filter((r) => r.userId === m.userId)),
    }))
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));

  const history: Contribution[] = rows
    .filter((r) => people.has(r.userId))
    .slice(0, 500)
    .map((r) => ({
      id: r.id,
      userId: r.userId,
      name: people.get(r.userId)!.name,
      amount: r.amount,
      createdAt: r.createdAt,
      recordedBy: r.recordedBy === r.userId ? null : (people.get(r.recordedBy)?.name ?? null),
    }));

  const detail: FundDetail = { ...summarize(fund, user.id, role, rows, memberRows.length), members, contributions: history };
  return ok({ fund: detail });
});

/** Owner/Admin: change the target date and/or the group quota. */
export const updateFund = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  if (!canManage(role)) fail(403, "Only the Owner or an Admin can change this.");
  const body = await readJson(req);

  const quota = body.quota === undefined ? fund.quota : amountField(body.quota, "The group quota");
  const targetDate = body.targetDate === undefined ? fund.target_date : targetDateField(body.targetDate, fund.start_date);

  await funds.doc(fund.id).update({ quota, targetDate });
  return ok();
});

/** Owner only: deletes the fund and its history. */
export const deleteFund = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  if (role !== "Owner") fail(403, "Only the Owner can delete this fund.");
  await Promise.all([
    deleteWhere(contributions.where("fundId", "==", fund.id)),
    deleteWhere(memberships.where("fundId", "==", fund.id)),
    deleteWhere(bans.where("fundId", "==", fund.id)),
  ]);
  await fundCodes.doc(fund.code.toLowerCase()).delete();
  await funds.doc(fund.id).delete();
  return ok();
});

export const leaveFund = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  if (role === "Owner") fail(400, "Make someone else the Owner first, or delete the fund.");
  await memberships.doc(pairId(fund.id, user.id)).delete();
  return ok();
});

/**
 * Records a contribution. Members log their own; the Owner, Admins and the
 * Treasurer can also log one for another member. No real money moves.
 */
export const addContribution = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  const body = await readJson(req);
  const amount = amountField(body.amount, "The amount");

  let forUser = user.id;
  if (body.userId !== undefined && body.userId !== user.id) {
    if (!canRecordForOthers(role)) fail(403, "Only the Owner, an Admin or the Treasurer can record for others.");
    if (typeof body.userId !== "string" || !(await roleOf(fund.id, body.userId))) fail(400, "Pick a member of this fund.");
    forUser = body.userId as string;
  }

  await contributions.add({ fundId: fund.id, userId: forUser, recordedBy: user.id, amount, createdAt: nowISO() });
  return ok({ ok: true }, { status: 201 });
});

/** Removes a wrong entry: your own, or anyone's if you're Owner, Admin or Treasurer. */
export const deleteContribution = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  const ref = contributions.doc(idParam(req.params.cid));
  const doc = await ref.get();
  if (!doc.exists || doc.data()!.fundId !== fund.id) fail(404, "That contribution is already gone.");
  const row = doc.data()!;
  const own = row.userId === user.id && row.recordedBy === user.id;
  if (!own && !canRecordForOthers(role)) fail(403, "You can only remove contributions you logged yourself.");
  await ref.delete();
  return ok();
});

/** Changes a member's role. Making someone Owner hands over ownership (you become an Admin). */
export const setRole = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  const targetId = idParam(req.params.uid);
  if (targetId === user.id) fail(400, "You can't change your own role.");
  const target = await roleOf(fund.id, targetId);
  if (!target) fail(404, "That person isn't in this fund.");

  const body = await readJson(req);
  const newRole = body.role as Role;
  if (!assignableRoles(role, target!).includes(newRole)) fail(403, "You can't give that role.");

  const batch = db.batch();
  if (newRole === "Owner") batch.update(memberships.doc(pairId(fund.id, user.id)), { role: "Admin" });
  batch.update(memberships.doc(pairId(fund.id, targetId)), { role: newRole });
  await batch.commit();
  return ok();
});

/** Removes a member. They can't rejoin with the code. Their past contributions stay in the total. */
export const kickMember = authed(async (req, user) => {
  const { fund, role } = await loadMembership(idParam(req.params.id), user.id);
  const targetId = idParam(req.params.uid);
  if (targetId === user.id) fail(400, "Use Leave fund to remove yourself.");
  const target = await roleOf(fund.id, targetId);
  if (!target) fail(404, "That person isn't in this fund.");
  if (!canKick(role, target!)) fail(403, "You can't remove that member.");

  const batch = db.batch();
  batch.delete(memberships.doc(pairId(fund.id, targetId)));
  batch.set(bans.doc(pairId(fund.id, targetId)), { fundId: fund.id, userId: targetId });
  await batch.commit();
  return ok();
});
