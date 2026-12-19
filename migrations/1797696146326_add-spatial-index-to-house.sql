-- Up Migration

CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE house
ADD COLUMN geom GEOGRAPHY(Point, 4326);

UPDATE house
SET geom = ST_SetSRID(
  ST_MakePoint(
    SPLIT_PART(position, ',', 2)::double precision, -- lng
    SPLIT_PART(position, ',', 1)::double precision  -- lat
  ),
  4326
)::geography
WHERE position IS NOT NULL AND position LIKE '%,%';

CREATE INDEX idx_house_geom ON house USING GIST (geom);

-- Down Migration

DROP INDEX IF EXISTS idx_house_geom;
ALTER TABLE house DROP COLUMN IF EXISTS geom;
