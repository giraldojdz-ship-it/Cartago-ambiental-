-- Up Migration

INSERT INTO truck (id, brand, type, capacity_kg, crew) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Kenworth T800', 'semi_truck', '35000', 2),
  ('22222222-2222-2222-2222-222222222222', 'Chevrolet NHR', 'truck', '4500', 2),
  ('33333333-3333-3333-3333-333333333333', 'Renault Master', 'van', '1500', 1);

INSERT INTO house (id, address, type, status, position) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Calle 10 # 4-25, Cartago', 'warehouse', 'active', '4.7464,-75.9117'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Carrera 4 # 15-80, Cartago', 'branch', 'active', '4.7421,-75.9145'),
  ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Variante Norte Km 2, Cartago', 'distribution_center', 'maintenance', '4.7550,-75.9050');

-- Down Migration

DELETE FROM house WHERE id IN (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
  'cccccccc-cccc-cccc-cccc-cccccccccccc'
);

DELETE FROM truck WHERE id IN (
  '11111111-1111-1111-1111-111111111111',
  '22222222-2222-2222-2222-222222222222',
  '33333333-3333-3333-3333-333333333333'
);
