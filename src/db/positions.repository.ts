import { query } from './index.js';

export type InsertTruckPositionInput = {
  truck_id: string;
  lat: number;
  lng: number;
  speed: number;
  created_at?: string;
};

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
