-- Up Migration

UPDATE notification n
SET message = t.brand || ' está a ' || ROUND(n.distance_m) || ' m de ' || h.address
FROM truck t, house h
WHERE n.truck_id = t.id
  AND n.house_id = h.id;

INSERT INTO truck (id, brand, type, capacity_kg, crew) VALUES
  ('44444444-4444-4444-4444-444444444444', 'Hino Dutro', 'truck', '4000', 2);

INSERT INTO house (id, address, type, status, position, geom, route_id, alert_priority) VALUES
  (
    'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    'Calle 8 # 2-10, Cartago',
    'branch',
    'active',
    '4.7700,-75.8900',
    ST_SetSRID(ST_MakePoint(-75.8900, 4.7700), 4326)::geography,
    NULL,
    'alta'
  );

INSERT INTO users (id, house_id, name, email, phone) VALUES
  (
    'd5555555-5555-5555-5555-555555555555',
    'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
    'Sofia Vargas',
    'sofia.vargas@example.com',
    '3005555555'
  );

INSERT INTO route (id, truck_id, name, start_time, end_time) VALUES
  (
    'f3333333-3333-3333-3333-333333333333',
    '44444444-4444-4444-4444-444444444444',
    'Ruta Prueba',
    '06:00',
    '18:00'
  );

INSERT INTO route_day (route_id, weekday) VALUES
  ('f3333333-3333-3333-3333-333333333333', 1),
  ('f3333333-3333-3333-3333-333333333333', 2),
  ('f3333333-3333-3333-3333-333333333333', 3),
  ('f3333333-3333-3333-3333-333333333333', 4),
  ('f3333333-3333-3333-3333-333333333333', 5),
  ('f3333333-3333-3333-3333-333333333333', 6),
  ('f3333333-3333-3333-3333-333333333333', 7);

INSERT INTO route_point (route_id, seq, lat, lng) VALUES
  ('f3333333-3333-3333-3333-333333333333', 1, 4.7720, -75.8920),
  ('f3333333-3333-3333-3333-333333333333', 2, 4.7710, -75.8910),
  ('f3333333-3333-3333-3333-333333333333', 3, 4.7700, -75.8900),
  ('f3333333-3333-3333-3333-333333333333', 4, 4.7690, -75.8890);

UPDATE route r
SET geom = line.geom
FROM (
  SELECT
    route_id,
    ST_SetSRID(
      ST_MakeLine(ST_MakePoint(lng, lat) ORDER BY seq),
      4326
    )::geography AS geom
  FROM route_point
  WHERE route_id = 'f3333333-3333-3333-3333-333333333333'
  GROUP BY route_id
) line
WHERE r.id = line.route_id;

UPDATE house
SET route_id = 'f3333333-3333-3333-3333-333333333333'
WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

INSERT INTO truck_position (truck_id, lat, lng, speed) VALUES
  ('44444444-4444-4444-4444-444444444444', 4.7820, -75.8780, 18);

-- Down Migration

DELETE FROM truck_position
WHERE truck_id = '44444444-4444-4444-4444-444444444444';

UPDATE house
SET route_id = NULL
WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

DELETE FROM route_point
WHERE route_id = 'f3333333-3333-3333-3333-333333333333';

DELETE FROM route_day
WHERE route_id = 'f3333333-3333-3333-3333-333333333333';

DELETE FROM route
WHERE id = 'f3333333-3333-3333-3333-333333333333';

DELETE FROM users
WHERE id = 'd5555555-5555-5555-5555-555555555555';

DELETE FROM house
WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

DELETE FROM truck
WHERE id = '44444444-4444-4444-4444-444444444444';
