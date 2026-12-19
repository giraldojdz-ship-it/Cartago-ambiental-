-- Up Migration

ALTER TABLE route
ADD COLUMN end_time TIME;

UPDATE route
SET end_time = '10:00'
WHERE id = 'f1111111-1111-1111-1111-111111111111';

UPDATE route
SET end_time = '11:30'
WHERE id = 'f2222222-2222-2222-2222-222222222222';

UPDATE route
SET end_time = start_time + INTERVAL '4 hours'
WHERE end_time IS NULL;

ALTER TABLE route
ALTER COLUMN end_time SET NOT NULL;

-- Down Migration

ALTER TABLE route
DROP COLUMN IF EXISTS end_time;
