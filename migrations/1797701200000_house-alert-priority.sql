-- Up Migration

CREATE TABLE house_alert_priority_enum (
  id VARCHAR(20) PRIMARY KEY
);

INSERT INTO house_alert_priority_enum (id) VALUES ('alta'), ('media'), ('baja');

ALTER TABLE house
ADD COLUMN alert_priority VARCHAR(20) NOT NULL DEFAULT 'media'
REFERENCES house_alert_priority_enum(id) ON UPDATE CASCADE ON DELETE RESTRICT;

UPDATE house SET alert_priority = 'alta'
WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

UPDATE house SET alert_priority = 'media'
WHERE id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

UPDATE house SET alert_priority = 'baja'
WHERE id = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

-- Down Migration

ALTER TABLE house DROP COLUMN IF EXISTS alert_priority;
DROP TABLE IF EXISTS house_alert_priority_enum;
