import { useCallback, useEffect, useState } from "react";
import { Donut } from "../components/Donut";
import {
  AddContributionModal,
  HistoryModal,
  KickModal,
  LeaveOrDeleteModal,
  QuotaModal,
  RolesModal,
  TargetDateModal,
} from "../components/FundModals";
import { ArrowLeftIcon } from "../components/Icons";
import { StartFundModal, type StartMode } from "../components/StartFundModal";
import { api, ApiError, errorMessage } from "../lib/api";
import { formatLongDate, formatNumber, formatPeso, parseDate } from "../lib/format";
import { assignableRoles, canKick, canManage, percent, type FundDetail } from "../lib/fundTypes";
import { navigate } from "../lib/router";
import { useSession } from "../lib/session";

/** #/funds shows your first fund, #/funds/<id> a specific one. */
export function FundsPage({ id }: { id?: string }) {
  const { funds } = useSession();
  const [start, setStart] = useState<StartMode | null>(null);

  if (id) return <FundView key={id} id={Number(id)} />;
  if (funds === null)
    return (
      <p className="muted" role="status">
        Loading…
      </p>
    );
  const first = funds[0];
  if (first) return <FundView key={first.id} id={first.id} />;

  return (
    <div className="card empty-card">
      <h2>You're not in any fund yet</h2>
      <p className="muted">Create a sinking fund, or join your barkada's with their group code.</p>
      <div className="button-row">
        <button type="button" className="btn btn-primary" onClick={() => setStart("create")}>
          Create fund
        </button>
        <button type="button" className="btn btn-outline" onClick={() => setStart("join")}>
          Enter group code
        </button>
      </div>
      <StartFundModal mode={start} onModeChange={setStart} onClose={() => setStart(null)} />
    </div>
  );
}

type Dialog = "contribute" | "history" | "target" | "kick" | "roles" | "quota" | "leave";

function FundView({ id }: { id: number }) {
  const { user, reloadFunds } = useSession();
  const [fund, setFund] = useState<FundDetail | null>(null);
  const [error, setError] = useState<{ notFound: boolean; message: string } | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setFund(await api.fund(id));
      setError(null);
    } catch (err) {
      setError({ notFound: err instanceof ApiError && err.status === 404, message: errorMessage(err) });
    }
  }, [id]);

  useEffect(() => {
    if (Number.isSafeInteger(id) && id > 0) void load();
    else setError({ notFound: true, message: "" });
  }, [id, load]);

  /** After any change: refresh this fund and the Groups list / calendar. */
  const changed = useCallback(async () => {
    await Promise.all([load(), reloadFunds()]);
  }, [load, reloadFunds]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  if (error && (error.notFound || !fund)) {
    return (
      <div className="card empty-card" role="alert">
        <h2>{error.notFound ? "We couldn't find that fund" : "We couldn't load this fund"}</h2>
        {!error.notFound && <p>{error.message}</p>}
        <div className="button-row">
          {!error.notFound && (
            <button type="button" className="btn btn-primary" onClick={() => void load()}>
              Try again
            </button>
          )}
          <a className="btn btn-outline" href="#/groups">
            Return to Groups
          </a>
        </div>
      </div>
    );
  }

  if (!fund) {
    return (
      <p className="muted" role="status">
        Loading fund…
      </p>
    );
  }

  const pct = percent(fund.contributed, fund.quota);
  const fullyPaid = fund.yourContributed >= fund.yourQuota;
  const manager = canManage(fund.role);
  const others = fund.members.filter((m) => m.userId !== user.id);
  const canKickAnyone = others.some((m) => canKick(fund.role, m.role));
  const canEditRoles = others.some((m) => assignableRoles(fund.role, m.role).length > 0);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(fund.code);
      setCopied(true);
    } catch {
      /* clipboard blocked: the code is still on screen */
    }
  };

  const close = () => setDialog(null);
  const modalProps = { fund, onClose: close, onChanged: changed };

  return (
    <div className="page">
      <div className="fund-header">
        <div>
          <a className="pill-link" href="#/groups">
            <ArrowLeftIcon size={14} /> Return to Groups
          </a>
          <div className="fund-title-row">
            <h1 className="group-name large">{fund.name}</h1>
            <span className="date-pill">Target Date: {formatLongDate(parseDate(fund.targetDate))}</span>
          </div>
        </div>
        <div className="group-code">
          Group code:
          <button type="button" className="code-button" onClick={() => void copyCode()} title="Copy group code">
            {fund.code}
          </button>
          <span className="tiny muted block" aria-live="polite">
            {copied ? "Copied!" : "Tap to copy and share"}
          </span>
        </div>
      </div>

      <section className="card fund-summary" aria-label="Fund progress">
        <dl className="fund-stats">
          <div>
            <dt>
              <strong>Group</strong> Quota:
            </dt>
            <dd className="value">{formatNumber(fund.quota)}</dd>
          </div>
          <div>
            <dt>
              Total <strong>Group</strong> Contributions:
            </dt>
            <dd className="value">{formatNumber(fund.contributed)}</dd>
          </div>
          <div>
            <dt>
              Next <strong>Group</strong> contribution:
            </dt>
            {fund.nextContribution ? (
              <>
                <dd className="date">{formatLongDate(parseDate(fund.nextContribution))}</dd>
                <dd className="tiny muted">{fund.frequency} payment*</dd>
              </>
            ) : (
              <dd className="date">No more scheduled</dd>
            )}
          </div>
        </dl>

        <div className="fund-center">
          <Donut percent={pct} size={140} label={`${pct}% of the group quota saved`} />
          <button type="button" className="btn btn-primary" onClick={() => setDialog("contribute")}>
            Add contribution
          </button>
        </div>

        <dl className="fund-stats">
          <div>
            <dt>
              <strong>Your</strong> Quota:
            </dt>
            <dd className="value">{formatNumber(fund.yourQuota)}</dd>
          </div>
          <div>
            <dt>
              <strong>Your</strong> total contributions:
            </dt>
            <dd className="value">{formatNumber(fund.yourContributed)}</dd>
          </div>
          <div>
            <dt>
              <strong>Your</strong> next contribution:
            </dt>
            {fullyPaid ? (
              <>
                <dd className="date strong">FULLY PAID</dd>
                <dd className="tiny muted">Paid in advance*</dd>
              </>
            ) : fund.nextContribution ? (
              <>
                <dd className="date">{formatLongDate(parseDate(fund.nextContribution))}</dd>
                <dd className="tiny muted">{formatPeso(fund.yourPerPayment)} per payment*</dd>
              </>
            ) : (
              <dd className="date">{formatPeso(fund.yourQuota - fund.yourContributed)} left to pay</dd>
            )}
          </div>
        </dl>
      </section>

      <div className="fund-lower">
        <section className="card" aria-labelledby="recent-title">
          <h2 id="recent-title" className="card-title center">
            Recent Contributions
          </h2>
          {fund.contributions.length === 0 ? (
            <p className="muted center tiny">No contributions yet. Be the first!</p>
          ) : (
            <ul className="row-list">
              {fund.contributions.slice(0, 5).map((c) => (
                <li key={c.id}>
                  <span>{c.name}</span>
                  <span className="chip">+ {formatNumber(c.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="members-title">
          <h2 id="members-title" className="card-title center">
            Group Members
          </h2>
          <ul className="row-list">
            {fund.members.map((m) => (
              <li key={m.userId}>
                <span className="chip role">{m.role}</span>
                <span>
                  {m.name}
                  {m.userId === user.id && <span className="muted"> (you)</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <div className="fund-actions">
          {manager && (
            <button type="button" className="btn btn-outline" onClick={() => setDialog("target")}>
              Change Target Date
            </button>
          )}
          {canKickAnyone && (
            <button type="button" className="btn btn-outline" onClick={() => setDialog("kick")}>
              Kick Member
            </button>
          )}
          {canEditRoles && (
            <button type="button" className="btn btn-outline" onClick={() => setDialog("roles")}>
              Edit Roles
            </button>
          )}
          {manager && (
            <button type="button" className="btn btn-outline" onClick={() => setDialog("quota")}>
              Edit Quota
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={() => setDialog("history")}>
            Contribution History
          </button>
          <button type="button" className="btn btn-ghost danger-text" onClick={() => setDialog("leave")}>
            {fund.role === "Owner" ? "Delete fund" : "Leave fund"}
          </button>
        </div>
      </div>

      {/* Each dialog mounts only while open, so its form starts from the latest data. */}
      {dialog === "contribute" && <AddContributionModal {...modalProps} open />}
      {dialog === "history" && <HistoryModal {...modalProps} open />}
      {dialog === "target" && <TargetDateModal {...modalProps} open />}
      {dialog === "quota" && <QuotaModal {...modalProps} open />}
      {dialog === "roles" && <RolesModal {...modalProps} open />}
      {dialog === "kick" && <KickModal {...modalProps} open />}
      {dialog === "leave" && (
        <LeaveOrDeleteModal
          fund={fund}
          open
          onClose={close}
          onDone={async () => {
            close();
            await reloadFunds();
            navigate("/groups");
          }}
        />
      )}
    </div>
  );
}
