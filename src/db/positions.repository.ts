import { query } from './index.js';

export type InsertTruckPositionInput = {
  truck_id: string;
  lat: number;
  lng: number;
  speed: number;
  created_at?: string;
};

export type RecentTruckPosition = {
  lat: number;
  lng: number;
  speed: number | null;
  created_at: string;
  distance_m: number | null;
};

export async function findRecentTruckPositionsForHouse(
  houseId: string,
  truckId: string,
  limit = 12
) {
  const result = await query<RecentTruckPosition>(
    `SELECT
       p.lat,
       p.lng,
       p.speed,
       p.created_at,
       CASE
         WHEN h.geom IS NULL THEN NULL
         ELSE ST_Distance(
           h.geom,
           ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326)::geography
         )
       END AS distance_m
     FROM house h
     JOIN truck_position p ON p.truck_id = $2
     WHERE h.id = $1
     ORDER BY p.created_at DESC
     LIMIT $3`,
    [houseId, truckId, limit]
  );

  return result.rows.map((row) => ({
    ...row,
    lat: Number(row.lat),
    lng: Number(row.lng),
    speed: row.speed === null ? null : Number(row.speed),
    distance_m: row.distance_m === null ? null : Number(row.distance_m),
  }));
}

export async function findLastTruckVisitInRadius(
  houseId: string,
  truckId: string,
  radiusM: number
) {
  const result = await query<{ created_at: string; distance_m: number }>(
    `SELECT
       p.created_at,
       ST_Distance(
         h.geom,
         ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326)::geography
       ) AS distance_m
     FROM house h
     JOIN truck_position p ON p.truck_id = $2
     WHERE h.id = $1
       AND h.geom IS NOT NULL
       AND ST_DWithin(
         h.geom,
         ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326)::geography,
         $3
       )
     ORDER BY p.created_at DESC
     LIMIT 1`,
    [houseId, truckId, radiusM]
  );

  const row = result.rows[0];

  if (!row) {
    return null;
  }

  return {
    created_at: row.created_at,
    distance_m: Number(row.distance_m),
  };
}

export async function insertTruckPosition(input: InsertTruckPositionInput) {
  const { truck_id, lat, lng, speed, created_at } = input;

  if (created_at) {
    return query(
      `INSERT INTO truck_position (truck_id, lat, lng, speed, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [truck_id, lat, lng, speed, created_at]
    );
  }

  return query(
    `INSERT INTO truck_position (truck_id, lat, lng, speed)
     VALUES ($1, $2, $3, $4)`,
    [truck_id, lat, lng, speed]
  );
}
