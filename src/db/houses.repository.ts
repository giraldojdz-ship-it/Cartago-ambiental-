import { query } from './index.js';

export type NearbyHouse = {
  id: string;
  address: string;
  type: string;
  status: string;
  position: string | null;
  distance_m: number;
};

const NEARBY_RADIUS_METERS = 1500;

export async function findHousesWithinRadius(lat: number, lng: number) {
  const result = await query<NearbyHouse>(
    `SELECT
       id,
       address,
       type,
       status,
       position,
       ST_Distance(
         geom,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
       ) AS distance_m
     FROM house
     WHERE geom IS NOT NULL
       AND ST_DWithin(
         geom,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         $3
       )
     ORDER BY distance_m`,
    [lng, lat, NEARBY_RADIUS_METERS]
  );

  return result.rows;
}
