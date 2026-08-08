import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Account, Run } from '../lib/types';
import { TRIGGER_LABELS } from '../lib/types';

export default function RunHistory() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [accountsById, setAccountsById] = useState<Record<string, Account>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const [{ data: runsData, error: runsError }, { data: accountsData }] =
        await Promise.all([
          supabase
            .from('runs')
            .select('*')
            .order('started_at', { ascending: false }),
          supabase.from('accounts').select('*'),
        ]);
      if (cancelled) return;
      if (runsError) setError(runsError.message);
      setRuns(runsData ?? []);
      setAccountsById(
        Object.fromEntries((accountsData ?? []).map((a) => [a.id, a]))
      );
      setLoading(false);
    };

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <p>Loading run history…</p>;
  if (error) return <p className="error-text">{error}</p>;

  return (
    <div>
      <h2>Run history</h2>
      {runs.length === 0 && <p>No reports have been run yet.</p>}
      {runs.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Started</th>
              <th>Accounts</th>
              <th>Triggers</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id}>
                <td>{new Date(run.started_at).toLocaleString()}</td>
                <td>
                  {run.account_ids
                    .map((id) => accountsById[id]?.name ?? id)
                    .join(', ')}
                </td>
                <td>
                  {run.triggers
                    .map((t) => TRIGGER_LABELS[t] ?? t)
                    .join(', ')}
                </td>
                <td>{run.status}</td>
                <td>
                  <Link to={`/runs/${run.id}`}>View results</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
