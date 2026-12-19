import { query } from './index.js';

export type LatestTruckPosition = {
  truck_id: string;
  brand: string;
  type: string;
  lat: number | null;
  lng: number | null;
  speed: number | null;
  created_at: string | null;
  distance_m: number | null;
};

export async function findTruckById(truckId: string) {
  const result = await query<{ id: string; brand: string; type: string }>(
    `SELECT id, brand, type
     FROM truck
     WHERE id = $1`,
    [truckId]
  );

  return result.rows[0] ?? null;
}

export type LatestTruckCatalogRow = {
  truck_id: string;
  brand: string;
  speed: number | null;
  created_at: string | null;
  nearest_address: string | null;
  nearest_distance_m: number | null;
};

export async function findLatestTruckCatalog() {
  const result = await query<LatestTruckCatalogRow>(
    `SELECT
       t.id AS truck_id,
       t.brand,
       latest.speed,
       latest.created_at,
       nearest.address AS nearest_address,
       nearest.distance_m AS nearest_distance_m
     FROM truck t
     LEFT JOIN LATERAL (
       SELECT lat, lng, speed, created_at
       FROM truck_position
       WHERE truck_id = t.id
       ORDER BY created_at DESC
       LIMIT 1
     ) latest ON true
     LEFT JOIN LATERAL (
       SELECT
         h.address,
         ST_Distance(
           h.geom,
           ST_SetSRID(ST_MakePoint(latest.lng, latest.lat), 4326)::geography
         ) AS distance_m
       FROM house h
       WHERE h.geom IS NOT NULL
         AND latest.lat IS NOT NULL
       ORDER BY distance_m
       LIMIT 1
     ) nearest ON true
     ORDER BY t.brand`
  );

  return result.rows.map((row) => ({
    ...row,
    speed: row.speed === null ? null : Number(row.speed),
    nearest_distance_m:
      row.nearest_distance_m === null ? null : Number(row.nearest_distance_m),
  }));
}

export async function findLatestTruckPositionsForHouse(houseId: string) {
  const result = await query<LatestTruckPosition>(
    `SELECT
       t.id AS truck_id,
       t.brand,
       t.type,
       latest.lat,
       latest.lng,
       latest.speed,
       latest.created_at,
       CASE
         WHEN latest.lat IS NULL OR h.geom IS NULL THEN NULL
         ELSE ST_Distance(
           h.geom,
           ST_SetSRID(ST_MakePoint(latest.lng, latest.lat), 4326)::geography
         )
       END AS distance_m
     FROM truck t
     JOIN house h ON h.id = $1
     LEFT JOIN LATERAL (
       SELECT lat, lng, speed, created_at
       FROM truck_position
       WHERE truck_id = t.id
       ORDER BY created_at DESC
       LIMIT 1
     ) latest ON true
     ORDER BY t.brand`,
    [houseId]
  );

  return result.rows;
}
