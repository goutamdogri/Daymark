ALTER TABLE daymark.accounts
  ADD COLUMN activity_version uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN timer_version uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN archived_projects text[] NOT NULL DEFAULT '{}';

ALTER TABLE daymark.entries
  ALTER COLUMN end_at DROP NOT NULL,
  ADD COLUMN active tstzmultirange,
  ADD COLUMN state text NOT NULL DEFAULT 'finished' CHECK (state IN ('running','paused','finished')),
  ADD COLUMN revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN project text NOT NULL DEFAULT '',
  ADD COLUMN category text NOT NULL DEFAULT '',
  ADD COLUMN tags text[] NOT NULL DEFAULT '{}';

UPDATE daymark.entries SET active=tstzmultirange(tstzrange(start_at,end_at,'[)'));
ALTER TABLE daymark.entries
  ALTER COLUMN active SET NOT NULL,
  ADD CONSTRAINT active_bounds CHECK (
    NOT isempty(active) AND lower(active)=start_at AND
    (upper(active) IS NOT DISTINCT FROM end_at) AND
    (state='running')=(end_at IS NULL) AND
    (deleted_at IS NULL OR state='finished')
  );
CREATE UNIQUE INDEX one_timer_per_account ON daymark.entries(owner) WHERE state<>'finished';
