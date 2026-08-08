import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Account, TriggerType } from '../lib/types';
import { TRIGGER_LABELS } from '../lib/types';

const ALL_TRIGGERS = Object.keys(TRIGGER_LABELS) as TriggerType[];

export default function RunReport() {
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAccountIds, setSelectedAccountIds] = useState<Set<string>>(
    new Set()
  );
  const [selectedTriggers, setSelectedTriggers] = useState<Set<TriggerType>>(
    new Set(ALL_TRIGGERS)
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    supabase
      .from('accounts')
      .select('*')
      .eq('status', 'active')
      .order('name')
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setAccounts(data ?? []);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleAccount = (id: string) => {
    setSelectedAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleTrigger = (trigger: TriggerType) => {
    setSelectedTriggers((prev) => {
      const next = new Set(prev);
      if (next.has(trigger)) next.delete(trigger);
      else next.add(trigger);
      return next;
    });
  };

  const handleRun = async () => {
    setSubmitting(true);
    setError('');
    try {
      const { data, error } = await supabase.functions.invoke('run-report', {
        body: {
          account_ids: Array.from(selectedAccountIds),
          triggers: Array.from(selectedTriggers),
        },
      });
      if (error) throw error;
      const runId = data?.run_id;
      if (runId) {
        navigate(`/runs/${runId}`);
      } else {
        navigate('/history');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to start report. Has the run-report edge function been deployed?'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <p>Loading accounts…</p>;

  return (
    <div>
      <h2>Run a report</h2>

      {error && <p className="error-text">{error}</p>}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Accounts</h3>
        {accounts.length === 0 && (
          <p style={{ color: 'var(--text-muted)' }}>
            No active accounts yet. Add some on the Manage accounts page.
          </p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {accounts.map((account) => (
            <label
              key={account.id}
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <input
                type="checkbox"
                checked={selectedAccountIds.has(account.id)}
                onChange={() => toggleAccount(account.id)}
              />
              {account.name}
              {account.vertical && (
                <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                  ({account.vertical})
                </span>
              )}
            </label>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Triggers</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {ALL_TRIGGERS.map((trigger) => (
            <label
              key={trigger}
              style={{ display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <input
                type="checkbox"
                checked={selectedTriggers.has(trigger)}
                onChange={() => toggleTrigger(trigger)}
              />
              {TRIGGER_LABELS[trigger]}
            </label>
          ))}
        </div>
      </div>

      <button
        className="btn"
        disabled={
          submitting ||
          selectedAccountIds.size === 0 ||
          selectedTriggers.size === 0
        }
        onClick={handleRun}
      >
        {submitting ? 'Running…' : 'Run Report'}
      </button>
      {submitting && (
        <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
          This can take a minute or two per account — it's live web research.
        </p>
      )}
    </div>
  );
}
