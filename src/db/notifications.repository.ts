import { query } from './index.js';

export type NotificationRow = {
  id: string;
  user_id: string;
  house_id: string;
  truck_id: string;
  lat: number;
  lng: number;
  distance_m: number;
  message: string;
  created_at: string;
};

export type CreateNotificationInput = {
  user_id: string;
  house_id: string;
  truck_id: string;
  lat: number;
  lng: number;
  distance_m: number;
  message: string;
};

const DEDUPE_SECONDS = 30;

export async function createNotificationIfNeeded(input: CreateNotificationInput) {
  const recent = await query<{ id: string }>(
    `SELECT id
     FROM notification
     WHERE user_id = $1
       AND truck_id = $2
       AND created_at > NOW() - ($3 || ' seconds')::interval
     LIMIT 1`,
    [input.user_id, input.truck_id, String(DEDUPE_SECONDS)]
  );

  if (recent.rows[0]) {
    return null;
  }

  const result = await query<NotificationRow>(
    `INSERT INTO notification (
       user_id, house_id, truck_id, lat, lng, distance_m, message
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, user_id, house_id, truck_id, lat, lng, distance_m, message, created_at`,
    [
      input.user_id,
      input.house_id,
      input.truck_id,
      input.lat,
      input.lng,
      input.distance_m,
      input.message,
    ]
  );

  return result.rows[0] ?? null;
}

export async function findRecentNotificationsByUserId(userId: string, limit = 10) {
  const result = await query<NotificationRow>(
    `SELECT id, user_id, house_id, truck_id, lat, lng, distance_m, message, created_at
     FROM notification
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit]
  );

  return result.rows;
}
