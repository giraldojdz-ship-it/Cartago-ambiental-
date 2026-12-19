-- Up Migration
ALTER TABLE truck_position
ADD COLUMN speed DOUBLE PRECISION NOT NULL DEFAULT 0;
-- Down Migration
ALTER TABLE truck_position
DROP COLUMN speed;