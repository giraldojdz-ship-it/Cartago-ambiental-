import { query } from './index.js';

export type HouseUser = {
  id: string;
  house_id: string;
  name: string;
  email: string;
  phone: string;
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
