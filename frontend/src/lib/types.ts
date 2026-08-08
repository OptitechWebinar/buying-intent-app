export type AccountStatus = 'active' | 'flagged_for_review' | 'removed';

export interface Account {
  id: string;
  name: string;
  ticker: string | null;
  is_public: boolean;
  vertical: string | null;
  states: string[] | null;
  us_partner_affiliate: string | null;
  status: AccountStatus;
  status_note: string | null;
  created_at: string;
  updated_at: string;
}

export type TriggerType =
  | 'sec_edgar'
  | 'fcc_ecfs'
  | 'general_news'
  | 'vertical_trigger';

export type RunStatus = 'running' | 'complete' | 'failed';

export interface Run {
  id: string;
  requested_by: string | null;
  account_ids: string[];
  triggers: TriggerType[];
  status: RunStatus;
  started_at: string;
  completed_at: string | null;
  error: string | null;
}

export type SignalCategory = 'account_hard_trigger' | 'vertical_trigger';

export type ServiceLine =
  | 'carrier_aggregation'
  | 'pots_replacement'
  | 'vmware_exit'
  | 'ibm_fusion_openshift'
  | 'racktop_security';

export interface Finding {
  id: string;
  run_id: string;
  account_id: string;
  signal_category: SignalCategory;
  signal_type: string | null;
  tier: 1 | 2 | 3;
  finding_date: string | null;
  source_url: string | null;
  summary: string;
  outreach_angle: string | null;
  service_line: ServiceLine | null;
  created_at: string;
}

export interface ProofPoint {
  id: string;
  run_id: string;
  account_id: string;
  summary: string;
  source_url: string | null;
  created_at: string;
}

export const TRIGGER_LABELS: Record<TriggerType, string> = {
  sec_edgar: 'SEC EDGAR filings',
  fcc_ecfs: 'FCC ECFS copper retirement',
  general_news: 'General news',
  vertical_trigger: 'Vertical triggers',
};
