-- Up Migration
CREATE TABLE truck_enum (
  id VARCHAR(50) PRIMARY KEY
);

CREATE TABLE house_type_enum (
  id VARCHAR(50) PRIMARY KEY
);

CREATE TABLE house_status_enum (
  id VARCHAR(50) PRIMARY KEY
);

INSERT INTO truck_enum (id) VALUES ('truck'), ('van'), ('semi_truck');
INSERT INTO house_type_enum (id) VALUES ('warehouse'), ('branch'), ('distribution_center');
INSERT INTO house_status_enum (id) VALUES ('active'), ('inactive'), ('maintenance');

CREATE TABLE truck (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand VARCHAR(100) NOT NULL,
  type VARCHAR(50) NOT NULL REFERENCES truck_enum(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  capacity_kg VARCHAR(20) NOT NULL,
  crew SMALLINT NOT NULL
);

CREATE TABLE truck_position (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  truck_id UUID NOT NULL REFERENCES truck(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE INDEX idx_truck_position_truck_id ON truck_position(truck_id);

CREATE TABLE house (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  address VARCHAR(200) NOT NULL,
  type VARCHAR(50) NOT NULL REFERENCES house_type_enum(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  status VARCHAR(50) NOT NULL REFERENCES house_status_enum(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  position VARCHAR(100)
);

-- Down Migration

DROP TABLE IF EXISTS house;
DROP TABLE IF EXISTS truck_position;
DROP TABLE IF EXISTS truck;

DROP TABLE IF EXISTS house_status_enum;
DROP TABLE IF EXISTS house_type_enum;
DROP TABLE IF EXISTS truck_enum;





