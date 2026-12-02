import { useState } from "react";
import { Donut } from "../components/Donut";
import { PlusIcon } from "../components/Icons";
import { StartFundModal, type StartMode } from "../components/StartFundModal";
import { formatLongDate, formatNumber, parseDate } from "../lib/format";
import { percent, type FundSummary } from "../lib/fundTypes";
import { useSession } from "../lib/session";

export function GroupsPage() {
  const { funds, fundsError, reloadFunds } = useSession();
  const [start, setStart] = useState<StartMode | null>(null);

  return (
    <div className="page">
      <h1 className="section-title">Your groups:</h1>

      {fundsError && !funds ? (
        <div className="card empty-card" role="alert">
          <p>{fundsError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void reloadFunds()}>
            Try again
          </button>
        </div>
      ) : funds === null ? (
        <p className="muted" role="status">
          Loading your groups…
        </p>
      ) : funds.length === 0 ? (
        <div className="card empty-card">
          <h2>No groups yet</h2>
          <p className="muted">Create a sinking fund for your next trip, or join your barkada's with their code.</p>
        </div>
      ) : (
        <div className="grid-2">
          {funds.map((f) => (
            <GroupCard key={f.id} fund={f} />
          ))}
        </div>
      )}

      <button
        type="button"
        className="add-group"
        aria-label="Create a fund or join through a group code"
        onClick={() => setStart("create")}
      >
        <PlusIcon size={22} />
      </button>
      <p className="tiny muted center">Create a fund or join through a group code!</p>

      <StartFundModal mode={start} onModeChange={setStart} onClose={() => setStart(null)} />
    </div>
  );
}

function GroupCard({ fund }: { fund: FundSummary }) {
  const pct = percent(fund.contributed, fund.quota);
  return (
    <article className="card group-card">
      <h2 className="group-name">{fund.name}</h2>
      <div className="inner-card group-body">
        <Donut percent={pct} size={128} label={`${fund.name}: ${pct}% of the quota saved`} />
        <dl className="stat-list">
          <div>
            <dt>Group Quota:</dt>
            <dd className="value">{formatNumber(fund.quota)}</dd>
          </div>
          <div>
            <dt>Total Group Contributions:</dt>
            <dd className="value">{formatNumber(fund.contributed)}</dd>
          </div>
          <div>
            <dt>Next Group Contribution:</dt>
            <dd className="date">
              {fund.nextContribution ? formatLongDate(parseDate(fund.nextContribution)) : "No more scheduled"}
            </dd>
          </div>
          <div className="target">
            <dt>Target Date:</dt>
            <dd>{formatLongDate(parseDate(fund.targetDate))}</dd>
          </div>
        </dl>
      </div>
      <a className="btn btn-dark btn-block" href={`#/funds/${fund.id}`}>
        See details
      </a>
    </article>
  );
}
