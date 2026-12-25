-- New kinds of work: the email checker, the profile finder and the scout.
alter table jobs drop constraint jobs_type_check;
alter table jobs add constraint jobs_type_check check (type in (
  'run_search', 'read_website', 'score_company', 'write_draft', 'read_inbox',
  'send_messages', 'prepare_follow_ups', 'remind_orders',
  'check_draft', 'find_profiles', 'scout'));
