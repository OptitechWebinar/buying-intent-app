-- Seed data from target-accounts.md.
-- Only account names are known at this point — ticker, vertical, states, and
-- us_partner_affiliate should be filled in via the "Manage accounts" page.
insert into accounts (name) values
  ('Teknor Apex Company'),
  ('UFP Technologies'),
  ('Tronox'),
  ('Entegris'),
  ('Align Precision'),
  ('Cross Insurance'),
  ('Teleflex'),
  ('Solis Mammography'),
  ('Myriad Genetics'),
  ('Litco LSO');
