import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Account, Finding, Run } from '../lib/types';

const CATEGORY_LABELS: Record<string, string> = {
  account_hard_trigger: 'Account hard triggers',
  vertical_trigger: 'Vertical triggers',
};

export default function ReportResults() {
  const { runId } = useParams<{ runId: string }>();
  const [run, setRun] = useState<Run | null>(null);
  const [accountsById, setAccountsById] = useState<Record<string, Account>>(
    {}
  );
  const [findings, setFindings] = useState<Finding[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;

    const load = async (showSpinner: boolean) => {
      if (showSpinner) setLoading(true);
      setError('');

      const { data: runData, error: runError } = await supabase
        .from('runs')
        .select('*')
        .eq('id', runId)
        .single();
      if (runError) {
        if (!cancelled) {
          setError(runError.message);
          setLoading(false);
        }
        return;
      }

      const [{ data: accountsData }, { data: findingsData }] =
        await Promise.all([
          supabase
            .from('accounts')
            .select('*')
            .in('id', runData.account_ids ?? []),
          supabase
            .from('findings')
            .select('*')
            .eq('run_id', runId)
            .order('tier', { ascending: true }),
        ]);

      if (cancelled) return;
      setRun(runData);
      setAccountsById(
        Object.fromEntries((accountsData ?? []).map((a) => [a.id, a]))
      );
      setFindings(findingsData ?? []);
      setLoading(false);
    };

    load(true);
    // The edge function processes accounts in the background after
    // returning, so poll while the run is still marked as running.
    const interval = setInterval(() => {
      setRun((current) => {
        if (current?.status === 'running') load(false);
        return current;
      });
    }, 4000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [runId]);

  if (loading) return <p>Loading report…</p>;
  if (error) return <p className="error-text">{error}</p>;
  if (!run) return <p>Run not found.</p>;

  const flaggedAccounts = Object.values(accountsById).filter(
    (a) => a.status === 'flagged_for_review'
  );

  const byCategory = findings.reduce<Record<string, Finding[]>>(
    (acc, finding) => {
      (acc[finding.signal_category] ??= []).push(finding);
      return acc;
    },
    {}
  );

  return (
    <div>
      <p>
        <Link to="/history">&larr; Run history</Link>
      </p>
      <h2>Report results</h2>
      <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
        Started {new Date(run.started_at).toLocaleString()} · status:{' '}
        {run.status}
      </p>

      {run.status === 'failed' && run.error && (
        <p className="error-text">{run.error}</p>
      )}

      {flaggedAccounts.map((account) => (
        <div className="banner" key={account.id}>
          {account.name} status may need review — flagged during this run.
          {account.status_note ? ` ${account.status_note}` : ''}
        </div>
      ))}

      {run.status === 'running' && <p>Report is still running…</p>}

      {run.status === 'complete' && findings.length === 0 && (
        <p>No findings for this run.</p>
      )}

      {Object.entries(byCategory).map(([category, categoryFindings]) => (
        <div key={category} style={{ marginBottom: 32 }}>
          <h3>{CATEGORY_LABELS[category] ?? category}</h3>
          {[1, 2, 3].map((tier) => {
            const tierFindings = categoryFindings.filter(
              (f) => f.tier === tier
            );
            if (tierFindings.length === 0) return null;
            return (
              <div key={tier} style={{ marginBottom: 16 }}>
                <span className={`badge tier-${tier}`}>Tier {tier}</span>
                <table style={{ marginTop: 8 }}>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Signal type</th>
                      <th>Date</th>
                      <th>Source</th>
                      <th>Summary</th>
                      <th>Outreach angle</th>
                      <th>Service line</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tierFindings.map((f) => (
                      <tr key={f.id}>
                        <td>{accountsById[f.account_id]?.name ?? '—'}</td>
                        <td>{f.signal_type ?? '—'}</td>
                        <td>{f.finding_date ?? '—'}</td>
                        <td>
                          {f.source_url ? (
                            <a
                              href={f.source_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              link
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{f.summary}</td>
                        <td>{f.outreach_angle ?? '—'}</td>
                        <td>{f.service_line ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
