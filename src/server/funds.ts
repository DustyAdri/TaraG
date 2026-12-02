// Sinking funds: create, join, view, contribute, and the Owner/Admin tools.
// Every handler checks membership; people outside a fund get a 404 for it.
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
import { db } from "./db";
import { fail, idParam, ok, readJson } from "./http";

const MAX_AMOUNT = 100_000_000;
const MAX_MEMBERS = 50;
const MAX_FUNDS_PER_USER = 50;

interface FundRow {
  id: number;
  name: string;
  code: string;
  quota: number;
  frequency: Frequency;
  start_date: string;
  target_date: string;
}

const today = () => toISO(new Date());

// ---------- reads ----------

const fundById = db.query<FundRow, [number]>("SELECT * FROM funds WHERE id = ?");
const roleOf = db.query<{ role: Role }, [number, number]>("SELECT role FROM members WHERE fund_id = ? AND user_id = ?");
const fundTotal = db.query<{ total: number }, [number]>(
  "SELECT COALESCE(SUM(amount), 0) AS total FROM contributions WHERE fund_id = ?",
);
const userTotal = db.query<{ total: number }, [number, number]>(
  "SELECT COALESCE(SUM(amount), 0) AS total FROM contributions WHERE fund_id = ? AND user_id = ?",
);
const memberCount = db.query<{ n: number }, [number]>("SELECT COUNT(*) AS n FROM members WHERE fund_id = ?");

/** The fund plus the user's role in it, or a 404 when they aren't a member. */
function loadMembership(fundId: number, userId: number): { fund: FundRow; role: Role } {
  const fund = fundById.get(fundId);
  const member = fund && roleOf.get(fundId, userId);
  if (!fund || !member) fail(404, "We couldn't find that fund.");
  return { fund: fund!, role: member!.role };
}

function summarize(fund: FundRow, userId: number, role: Role): FundSummary {
  const contributed = fundTotal.get(fund.id)!.total;
  const count = memberCount.get(fund.id)!.n;
  const yourContributed = userTotal.get(fund.id, userId)!.total;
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
function newCode(): string {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const code = Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
    if (!db.query("SELECT 1 FROM funds WHERE code = ?").get(code)) return code;
  }
}

// ---------- handlers ----------

export const listFunds = authed((_req, user) => {
  const rows = db
    .query<FundRow & { role: Role }, [number]>(
      `SELECT f.*, m.role FROM funds f JOIN members m ON m.fund_id = f.id
       WHERE m.user_id = ? ORDER BY f.target_date, f.id`,
    )
    .all(user.id);
  return ok({ funds: rows.map(({ role, ...fund }) => summarize(fund, user.id, role)) });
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

  const owned = db.query<{ n: number }, [number]>("SELECT COUNT(*) AS n FROM members WHERE user_id = ?").get(user.id)!;
  if (owned.n >= MAX_FUNDS_PER_USER) fail(400, `You can be in up to ${MAX_FUNDS_PER_USER} funds.`);

  const id = db.transaction(() => {
    const fund = db
      .query<{ id: number }, [string, string, number, string, string, string]>(
        `INSERT INTO funds (name, code, quota, frequency, start_date, target_date)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .get(name, newCode(), quota, frequency, startDate, targetDate)!;
    db.run("INSERT INTO members (fund_id, user_id, role) VALUES (?, ?, 'Owner')", [fund.id, user.id]);
    return fund.id;
  })();

  return ok({ id }, { status: 201 });
});

export const joinFund = authed(async (req, user) => {
  const body = await readJson(req);
  const code = str(body.code);
  if (!code) fail(400, "Enter the group code.");

  const fund = db.query<{ id: number }, [string]>("SELECT id FROM funds WHERE code = ?").get(code);
  if (!fund) fail(404, "No fund has that code. Check it with your group's admin.");
  const fundId = fund!.id;

  if (roleOf.get(fundId, user.id)) return ok({ id: fundId }); // already in it
  if (db.query("SELECT 1 FROM fund_bans WHERE fund_id = ? AND user_id = ?").get(fundId, user.id)) {
    fail(403, "You were removed from this fund, so you can't rejoin it.");
  }
  if (memberCount.get(fundId)!.n >= MAX_MEMBERS) fail(400, `This fund is full (${MAX_MEMBERS} members).`);
  const mine = db.query<{ n: number }, [number]>("SELECT COUNT(*) AS n FROM members WHERE user_id = ?").get(user.id)!;
  if (mine.n >= MAX_FUNDS_PER_USER) fail(400, `You can be in up to ${MAX_FUNDS_PER_USER} funds.`);

  db.run("INSERT INTO members (fund_id, user_id, role) VALUES (?, ?, 'Member')", [fundId, user.id]);
  return ok({ id: fundId }, { status: 201 });
});

export const getFund = authed((req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);

  const members = db
    .query<FundMember, [number]>(
      `SELECT u.id AS userId, u.name, u.username, m.role,
              (SELECT COALESCE(SUM(c.amount), 0) FROM contributions c
                WHERE c.fund_id = m.fund_id AND c.user_id = m.user_id) AS contributed
       FROM members m JOIN users u ON u.id = m.user_id
       WHERE m.fund_id = ?`,
    )
    .all(fund.id)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));

  const contributions = db
    .query<Contribution, [number]>(
      `SELECT c.id, c.user_id AS userId, u.name, c.amount, c.created_at AS createdAt,
              CASE WHEN c.recorded_by = c.user_id THEN NULL ELSE r.name END AS recordedBy
       FROM contributions c
       JOIN users u ON u.id = c.user_id
       JOIN users r ON r.id = c.recorded_by
       WHERE c.fund_id = ?
       ORDER BY c.created_at DESC, c.id DESC
       LIMIT 500`,
    )
    .all(fund.id);

  const detail: FundDetail = { ...summarize(fund, user.id, role), members, contributions };
  return ok({ fund: detail });
});

/** Owner/Admin: change the target date and/or the group quota. */
export const updateFund = authed(async (req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  if (!canManage(role)) fail(403, "Only the Owner or an Admin can change this.");
  const body = await readJson(req);

  const quota = body.quota === undefined ? fund.quota : amountField(body.quota, "The group quota");
  const targetDate = body.targetDate === undefined ? fund.target_date : targetDateField(body.targetDate, fund.start_date);

  db.run("UPDATE funds SET quota = ?, target_date = ? WHERE id = ?", [quota, targetDate, fund.id]);
  return ok();
});

/** Owner only: deletes the fund and its history. */
export const deleteFund = authed((req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  if (role !== "Owner") fail(403, "Only the Owner can delete this fund.");
  db.run("DELETE FROM funds WHERE id = ?", [fund.id]);
  return ok();
});

export const leaveFund = authed((req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  if (role === "Owner") fail(400, "Make someone else the Owner first, or delete the fund.");
  db.run("DELETE FROM members WHERE fund_id = ? AND user_id = ?", [fund.id, user.id]);
  return ok();
});

/**
 * Records a contribution. Members log their own; the Owner, Admins and the
 * Treasurer can also log one for another member. No real money moves.
 */
export const addContribution = authed(async (req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  const body = await readJson(req);
  const amount = amountField(body.amount, "The amount");

  let forUser = user.id;
  if (body.userId !== undefined && body.userId !== user.id) {
    if (!canRecordForOthers(role)) fail(403, "Only the Owner, an Admin or the Treasurer can record for others.");
    if (typeof body.userId !== "number" || !roleOf.get(fund.id, body.userId)) fail(400, "Pick a member of this fund.");
    forUser = body.userId as number;
  }

  db.run("INSERT INTO contributions (fund_id, user_id, recorded_by, amount) VALUES (?, ?, ?, ?)", [
    fund.id,
    forUser,
    user.id,
    amount,
  ]);
  return ok({ ok: true }, { status: 201 });
});

/** Removes a wrong entry: your own, or anyone's if you're Owner, Admin or Treasurer. */
export const deleteContribution = authed((req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  const row = db
    .query<{ user_id: number; recorded_by: number }, [number, number]>(
      "SELECT user_id, recorded_by FROM contributions WHERE id = ? AND fund_id = ?",
    )
    .get(idParam(req.params.cid), fund.id);
  if (!row) fail(404, "That contribution is already gone.");
  const own = row!.user_id === user.id && row!.recorded_by === user.id;
  if (!own && !canRecordForOthers(role)) fail(403, "You can only remove contributions you logged yourself.");
  db.run("DELETE FROM contributions WHERE id = ?", [idParam(req.params.cid)]);
  return ok();
});

/** Changes a member's role. Making someone Owner hands over ownership (you become an Admin). */
export const setRole = authed(async (req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  const targetId = idParam(req.params.uid);
  if (targetId === user.id) fail(400, "You can't change your own role.");
  const target = roleOf.get(fund.id, targetId);
  if (!target) fail(404, "That person isn't in this fund.");

  const body = await readJson(req);
  const newRole = body.role as Role;
  if (!assignableRoles(role, target!.role).includes(newRole)) fail(403, "You can't give that role.");

  db.transaction(() => {
    if (newRole === "Owner") {
      db.run("UPDATE members SET role = 'Admin' WHERE fund_id = ? AND user_id = ?", [fund.id, user.id]);
    }
    db.run("UPDATE members SET role = ? WHERE fund_id = ? AND user_id = ?", [newRole, fund.id, targetId]);
  })();
  return ok();
});

/** Removes a member. They can't rejoin with the code. Their past contributions stay in the total. */
export const kickMember = authed((req, user) => {
  const { fund, role } = loadMembership(idParam(req.params.id), user.id);
  const targetId = idParam(req.params.uid);
  if (targetId === user.id) fail(400, "Use Leave fund to remove yourself.");
  const target = roleOf.get(fund.id, targetId);
  if (!target) fail(404, "That person isn't in this fund.");
  if (!canKick(role, target!.role)) fail(403, "You can't remove that member.");

  db.transaction(() => {
    db.run("DELETE FROM members WHERE fund_id = ? AND user_id = ?", [fund.id, targetId]);
    db.run("INSERT OR IGNORE INTO fund_bans (fund_id, user_id) VALUES (?, ?)", [fund.id, targetId]);
  })();
  return ok();
});
