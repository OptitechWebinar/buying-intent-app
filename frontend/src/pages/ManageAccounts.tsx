import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import type { Account, AccountStatus } from '../lib/types';

type AccountForm = {
  name: string;
  ticker: string;
  is_public: boolean;
  vertical: string;
  states: string;
  us_partner_affiliate: string;
  status: AccountStatus;
  status_note: string;
};

const EMPTY_FORM: AccountForm = {
  name: '',
  ticker: '',
  is_public: false,
  vertical: '',
  states: '',
  us_partner_affiliate: '',
  status: 'active',
  status_note: '',
};

function accountToForm(account: Account): AccountForm {
  return {
    name: account.name,
    ticker: account.ticker ?? '',
    is_public: account.is_public,
    vertical: account.vertical ?? '',
    states: (account.states ?? []).join(', '),
    us_partner_affiliate: account.us_partner_affiliate ?? '',
    status: account.status,
    status_note: account.status_note ?? '',
  };
}

function formToPayload(form: AccountForm) {
  return {
    name: form.name.trim(),
    ticker: form.ticker.trim() || null,
    is_public: form.is_public,
    vertical: form.vertical.trim() || null,
    states: form.states
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
    us_partner_affiliate: form.us_partner_affiliate.trim() || null,
    status: form.status,
    status_note: form.status_note.trim() || null,
  };
}

export default function ManageAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newForm, setNewForm] = useState<AccountForm>(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<AccountForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadAccounts = async () => {
    const { data, error } = await supabase
      .from('accounts')
      .select('*')
      .order('name');
    if (error) setError(error.message);
    else setAccounts(data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    loadAccounts();
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    const { error } = await supabase
      .from('accounts')
      .insert(formToPayload(newForm));
    if (error) {
      setError(error.message);
    } else {
      setNewForm(EMPTY_FORM);
      await loadAccounts();
    }
    setCreating(false);
  };

  const startEdit = (account: Account) => {
    setEditingId(account.id);
    setEditForm(accountToForm(account));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm(EMPTY_FORM);
  };

  const handleSaveEdit = async (id: string) => {
    setSaving(true);
    setError('');
    const { error } = await supabase
      .from('accounts')
      .update(formToPayload(editForm))
      .eq('id', id);
    if (error) {
      setError(error.message);
    } else {
      setEditingId(null);
      await loadAccounts();
    }
    setSaving(false);
  };

  const handleMarkRemoved = async (account: Account) => {
    setError('');
    const { error } = await supabase
      .from('accounts')
      .update({ status: 'removed' })
      .eq('id', account.id);
    if (error) setError(error.message);
    else await loadAccounts();
  };

  if (loading) return <p>Loading accounts…</p>;

  return (
    <div>
      <h2>Manage accounts</h2>
      {error && <p className="error-text">{error}</p>}

      <div className="card" style={{ marginBottom: 24 }}>
        <h3 style={{ marginTop: 0 }}>Add account</h3>
        <form onSubmit={handleCreate}>
          <div className="form-row">
            <label htmlFor="new-name">Name</label>
            <input
              id="new-name"
              required
              value={newForm.name}
              onChange={(e) =>
                setNewForm({ ...newForm, name: e.target.value })
              }
            />
          </div>
          <div className="form-row">
            <label htmlFor="new-ticker">Ticker (blank if private)</label>
            <input
              id="new-ticker"
              value={newForm.ticker}
              onChange={(e) =>
                setNewForm({
                  ...newForm,
                  ticker: e.target.value,
                  is_public: e.target.value.trim() !== '',
                })
              }
            />
          </div>
          <div className="form-row">
            <label htmlFor="new-vertical">Vertical</label>
            <input
              id="new-vertical"
              value={newForm.vertical}
              onChange={(e) =>
                setNewForm({ ...newForm, vertical: e.target.value })
              }
              placeholder="e.g. diagnostics, manufacturing, legal services"
            />
          </div>
          <div className="form-row">
            <label htmlFor="new-states">States (comma-separated)</label>
            <input
              id="new-states"
              value={newForm.states}
              onChange={(e) =>
                setNewForm({ ...newForm, states: e.target.value })
              }
              placeholder="e.g. TX, OH, GA"
            />
          </div>
          <div className="form-row">
            <label htmlFor="new-affiliate">US partner / affiliate</label>
            <input
              id="new-affiliate"
              value={newForm.us_partner_affiliate}
              onChange={(e) =>
                setNewForm({
                  ...newForm,
                  us_partner_affiliate: e.target.value,
                })
              }
            />
          </div>
          <button className="btn" type="submit" disabled={creating}>
            {creating ? 'Adding…' : 'Add account'}
          </button>
        </form>
      </div>

      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Ticker</th>
            <th>Vertical</th>
            <th>States</th>
            <th>Partner/affiliate</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) =>
            editingId === account.id ? (
              <tr key={account.id}>
                <td>
                  <input
                    value={editForm.name}
                    onChange={(e) =>
                      setEditForm({ ...editForm, name: e.target.value })
                    }
                  />
                </td>
                <td>
                  <input
                    value={editForm.ticker}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        ticker: e.target.value,
                        is_public: e.target.value.trim() !== '',
                      })
                    }
                  />
                </td>
                <td>
                  <input
                    value={editForm.vertical}
                    onChange={(e) =>
                      setEditForm({ ...editForm, vertical: e.target.value })
                    }
                  />
                </td>
                <td>
                  <input
                    value={editForm.states}
                    onChange={(e) =>
                      setEditForm({ ...editForm, states: e.target.value })
                    }
                  />
                </td>
                <td>
                  <input
                    value={editForm.us_partner_affiliate}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        us_partner_affiliate: e.target.value,
                      })
                    }
                  />
                </td>
                <td>
                  <select
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        status: e.target.value as AccountStatus,
                      })
                    }
                  >
                    <option value="active">active</option>
                    <option value="flagged_for_review">
                      flagged_for_review
                    </option>
                    <option value="removed">removed</option>
                  </select>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button
                    className="btn"
                    disabled={saving}
                    onClick={() => handleSaveEdit(account.id)}
                  >
                    Save
                  </button>{' '}
                  <button className="btn-secondary" onClick={cancelEdit}>
                    Cancel
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={account.id}>
                <td>{account.name}</td>
                <td>{account.ticker ?? '—'}</td>
                <td>{account.vertical ?? '—'}</td>
                <td>{(account.states ?? []).join(', ') || '—'}</td>
                <td>{account.us_partner_affiliate ?? '—'}</td>
                <td>
                  <span className="badge">{account.status}</span>
                  {account.status_note && (
                    <div
                      style={{ fontSize: 12, color: 'var(--text-muted)' }}
                    >
                      {account.status_note}
                    </div>
                  )}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button
                    className="btn-secondary"
                    onClick={() => startEdit(account)}
                  >
                    Edit
                  </button>{' '}
                  {account.status !== 'removed' && (
                    <button
                      className="btn-secondary"
                      onClick={() => handleMarkRemoved(account)}
                    >
                      Mark inactive
                    </button>
                  )}
                </td>
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
}
