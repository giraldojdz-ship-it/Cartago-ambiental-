import { query } from './index.js';

export type HouseUser = {
  id: string;
  house_id: string;
  name: string;
  email: string;
  phone: string;
};

export type UserListItem = HouseUser & {
  address: string;
};

export type UserStatusRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  house_id: string;
  address: string;
  house_type: string;
  house_status: string;
  house_position: string | null;
  alert_priority: 'alta' | 'media' | 'baja';
};

export async function findUsersByHouseIds(houseIds: string[]) {
  if (houseIds.length === 0) {
    return [];
  }

  const result = await query<HouseUser>(
    `SELECT id, house_id, name, email, phone
     FROM users
     WHERE house_id = ANY($1::uuid[])
     ORDER BY name`,
    [houseIds]
  );

  return result.rows;
}

export async function listUsers() {
  const result = await query<UserListItem>(
    `SELECT u.id, u.house_id, u.name, u.email, u.phone, h.address
     FROM users u
     JOIN house h ON h.id = u.house_id
     ORDER BY u.name`
  );

  return result.rows;
}

export async function findUserStatusById(userId: string) {
  const result = await query<UserStatusRow>(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.phone,
       u.house_id,
       h.address,
       h.type AS house_type,
       h.status AS house_status,
       h.position AS house_position,
       h.alert_priority
     FROM users u
     JOIN house h ON h.id = u.house_id
     WHERE u.id = $1`,
    [userId]
  );

  return result.rows[0] ?? null;
}
