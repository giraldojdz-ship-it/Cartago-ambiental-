import { query } from './index.js';

export type AlertPriority = 'alta' | 'media' | 'baja';

export const ALERT_RADIUS_BY_PRIORITY: Record<AlertPriority, number> = {
  alta: 1500,
  media: 1000,
  baja: 500,
};

export type NearbyHouse = {
  id: string;
  address: string;
  type: string;
  status: string;
  position: string | null;
  route_id: string | null;
  alert_priority: AlertPriority;
  alert_radius_m: number;
  distance_m: number;
};

export function isAlertPriority(value: string): value is AlertPriority {
  return value === 'alta' || value === 'media' || value === 'baja';
}

export function radiusForPriority(priority: AlertPriority) {
  return ALERT_RADIUS_BY_PRIORITY[priority];
}

const HOUSE_RADIUS_SQL = `
  CASE h.alert_priority
    WHEN 'alta' THEN 1500
    WHEN 'media' THEN 1000
    ELSE 500
  END
`;

export async function findHousesWithinRadius(lat: number, lng: number) {
  const result = await query<NearbyHouse>(
    `SELECT
       h.id,
       h.address,
       h.type,
       h.status,
       h.position,
       h.route_id,
       h.alert_priority,
       ${HOUSE_RADIUS_SQL} AS alert_radius_m,
       ST_Distance(
         h.geom,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography
       ) AS distance_m
     FROM house h
     WHERE h.geom IS NOT NULL
       AND ST_DWithin(
         h.geom,
         ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography,
         ${HOUSE_RADIUS_SQL}
       )
     ORDER BY distance_m`,
    [lng, lat]
  );

  return result.rows.map((house) => ({
    ...house,
    alert_radius_m: Number(house.alert_radius_m),
    distance_m: Number(house.distance_m),
  }));
}

export type HouseRouteCatalogRow = {
  address: string;
  route_name: string | null;
  truck_brand: string | null;
};

export async function listHousesWithRoute() {
  const result = await query<HouseRouteCatalogRow>(
    `SELECT
       h.address,
       r.name AS route_name,
       t.brand AS truck_brand
     FROM house h
     LEFT JOIN route r ON r.id = h.route_id
     LEFT JOIN truck t ON t.id = r.truck_id
     ORDER BY h.address`
  );

  return result.rows;
}

export async function updateHouseAlertPriority(
  houseId: string,
  alertPriority: AlertPriority
) {
  const result = await query<{
    id: string;
    alert_priority: AlertPriority;
  }>(
    `UPDATE house
     SET alert_priority = $2
     WHERE id = $1
     RETURNING id, alert_priority`,
    [houseId, alertPriority]
  );

  const house = result.rows[0];

  if (!house) {
    return null;
  }

  return {
    ...house,
    alert_radius_m: radiusForPriority(house.alert_priority),
  };
}
