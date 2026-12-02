// The dialogs behind the fund page's buttons.
import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { formatLongDate, formatNumber, formatPeso, parseDate, toISO } from "../lib/format";
import {
  assignableRoles,
  canKick,
  canRecordForOthers,
  type FundDetail,
  type FundMember,
  type Role,
} from "../lib/fundTypes";
import { useSession } from "../lib/session";
import { FormError, Modal, useAction } from "./Modal";

interface ModalProps {
  fund: FundDetail;
  open: boolean;
  onClose: () => void;
  /** Reloads the fund after a change. */
  onChanged: () => Promise<void>;
}

/** A button that asks "Sure?" on the first click and acts on the second. */
function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  disabled,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={`btn btn-small ${armed ? "btn-danger" : "btn-outline"}`}
      disabled={disabled}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      onBlur={() => setArmed(false)}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

export function AddContributionModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { user } = useSession();
  const { busy, error, setError, run } = useAction();
  const forOthers = canRecordForOthers(fund.role);
  const [amount, setAmount] = useState(fund.yourPerPayment > 0 ? String(fund.yourPerPayment) : "");
  const [memberId, setMemberId] = useState(user.id);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n <= 0) return setError("Enter a whole peso amount above 0.");
    const done = await run(async () => {
      await api.addContribution(fund.id, n, memberId);
      await onChanged();
    });
    if (done) onClose();
  };

  return (
    <Modal open={open} title="Add contribution" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        {forOthers && (
          <label className="field">
            <span>Paid by</span>
            <select value={memberId} onChange={(e) => setMemberId(Number(e.target.value))}>
              {fund.members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.userId === user.id ? `${m.name} (you)` : m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span>Amount (₱)</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            data-autofocus
          />
          {memberId === user.id && fund.yourPerPayment > 0 && (
            <small className="muted">
              Your share per payment is {formatPeso(fund.yourPerPayment)} ({fund.paymentsLeft} payment
              {fund.paymentsLeft === 1 ? "" : "s"} left).
            </small>
          )}
        </label>
        <p className="tiny muted">This records money already paid into the fund. No real payment is made.</p>
        <FormError message={error} />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Saving…" : "Add contribution"}
        </button>
      </form>
    </Modal>
  );
}

export function HistoryModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { user } = useSession();
  const { busy, error, run } = useAction();
  const canRemove = (c: FundDetail["contributions"][number]) =>
    canRecordForOthers(fund.role) || (c.userId === user.id && c.recordedBy === null);

  return (
    <Modal open={open} title="Contribution History" onClose={onClose} wide>
      {fund.contributions.length === 0 ? (
        <p className="muted center">No contributions yet.</p>
      ) : (
        <ul className="history-list">
          {fund.contributions.map((c) => (
            <li key={c.id}>
              <span className="history-date">{formatLongDate(new Date(c.createdAt))}</span>
              <span className="history-name">
                {c.name}
                {c.recordedBy && <small className="muted block">logged by {c.recordedBy}</small>}
              </span>
              <span className="chip">+ {formatNumber(c.amount)}</span>
              {canRemove(c) ? (
                <ConfirmButton
                  label="Remove"
                  confirmLabel="Sure?"
                  disabled={busy}
                  onConfirm={() => void run(async () => {
                    await api.deleteContribution(fund.id, c.id);
                    await onChanged();
                  })}
                />
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}
      <FormError message={error} />
    </Modal>
  );
}

export function TargetDateModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { busy, error, setError, run } = useAction();
  const [date, setDate] = useState(fund.targetDate);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!date) return setError("Pick a date.");
    const done = await run(async () => {
      await api.updateFund(fund.id, { targetDate: date });
      await onChanged();
    });
    if (done) onClose();
  };

  return (
    <Modal open={open} title="Change Target Date" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span>New target date</span>
          <input type="date" value={date} min={toISO(tomorrow)} onChange={(e) => setDate(e.target.value)} />
          <small className="muted">Currently {formatLongDate(parseDate(fund.targetDate))}.</small>
        </label>
        <FormError message={error} />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Saving…" : "Save target date"}
        </button>
      </form>
    </Modal>
  );
}

export function QuotaModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { busy, error, setError, run } = useAction();
  const [quota, setQuota] = useState(String(fund.quota));
  const n = Number(quota);
  const valid = Number.isInteger(n) && n > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return setError("Enter a whole peso amount above 0.");
    const done = await run(async () => {
      await api.updateFund(fund.id, { quota: n });
      await onChanged();
    });
    if (done) onClose();
  };

  return (
    <Modal open={open} title="Edit Quota" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field">
          <span>Group quota (₱)</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={quota}
            onChange={(e) => setQuota(e.target.value)}
            data-autofocus
          />
          {valid && (
            <small className="muted">
              {formatPeso(Math.ceil(n / Math.max(1, fund.memberCount)))} each for {fund.memberCount} member
              {fund.memberCount === 1 ? "" : "s"}.
            </small>
          )}
        </label>
        <FormError message={error} />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Saving…" : "Save quota"}
        </button>
      </form>
    </Modal>
  );
}

export function RolesModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { user } = useSession();
  const others = fund.members.filter((m) => m.userId !== user.id);
  return (
    <Modal open={open} title="Edit Roles" onClose={onClose} wide>
      {others.length === 0 ? (
        <p className="muted center">Nobody else has joined yet. Share the group code: {fund.code}</p>
      ) : (
        <ul className="member-admin-list">
          {others.map((m) => (
            <RoleRow key={m.userId} fund={fund} member={m} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </Modal>
  );
}

function RoleRow({ fund, member, onChanged }: { fund: FundDetail; member: FundMember; onChanged: () => Promise<void> }) {
  const options = assignableRoles(fund.role, member.role);
  const [role, setRole] = useState<Role>(member.role);
  const { busy, error, run } = useAction();
  const changed = role !== member.role;

  const save = () =>
    run(async () => {
      await api.setRole(fund.id, member.userId, role);
      await onChanged();
    });

  return (
    <li>
      <span>
        {member.name}
        <small className="muted block">@{member.username}</small>
      </span>
      {options.length === 0 ? (
        <span className="chip role">{member.role}</span>
      ) : (
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label={`Role for ${member.name}`}>
          {[member.role, ...options.filter((r) => r !== member.role)].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      )}
      {changed ? (
        <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={() => void save()}>
          {role === "Owner" ? "Hand over" : "Save"}
        </button>
      ) : (
        <span />
      )}
      {changed && role === "Owner" && (
        <p className="tiny muted row-note">{member.name} becomes the Owner and you become an Admin.</p>
      )}
      {error && <p className="form-message row-note">{error}</p>}
    </li>
  );
}

export function KickModal({ fund, open, onClose, onChanged }: ModalProps) {
  const { user } = useSession();
  const { busy, error, run } = useAction();
  const kickable = fund.members.filter((m) => m.userId !== user.id && canKick(fund.role, m.role));

  return (
    <Modal open={open} title="Kick Member" onClose={onClose}>
      {kickable.length === 0 ? (
        <p className="muted center">There's nobody you can remove.</p>
      ) : (
        <>
          <p className="tiny muted">
            Removed members can't rejoin with the code. Their past contributions stay in the group total.
          </p>
          <ul className="member-admin-list">
            {kickable.map((m) => (
              <li key={m.userId}>
                <span>
                  {m.name}
                  <small className="muted block">
                    {m.role} · paid {formatPeso(m.contributed)}
                  </small>
                </span>
                <span />
                <ConfirmButton
                  label="Remove"
                  confirmLabel="Remove?"
                  disabled={busy}
                  onConfirm={() => void run(async () => {
                    await api.kick(fund.id, m.userId);
                    await onChanged();
                  })}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      <FormError message={error} />
    </Modal>
  );
}

/** Leave the fund (members) or delete it (Owner). */
export function LeaveOrDeleteModal({
  fund,
  open,
  onClose,
  onDone,
}: {
  fund: FundDetail;
  open: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
}) {
  const { busy, error, run } = useAction();
  const owner = fund.role === "Owner";

  const confirm = async () => {
    const done = await run(() => (owner ? api.deleteFund(fund.id) : api.leaveFund(fund.id)));
    if (done) await onDone();
  };

  return (
    <Modal open={open} title={owner ? "Delete fund" : "Leave fund"} onClose={onClose}>
      <div className="form">
        <p>
          {owner
            ? `This permanently deletes ${fund.name} and all of its contribution history for every member. It can't be undone.`
            : `You'll leave ${fund.name}. Your past contributions stay in the group total. You can rejoin later with the code.`}
        </p>
        <FormError message={error} />
        <div className="button-row">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void confirm()}>
            {busy ? "Working…" : owner ? "Delete fund" : "Leave fund"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
