import { query } from './index.js';

export type RoutePoint = {
  lat: number;
  lng: number;
};

export type HouseRoute = {
  id: string;
  name: string;
  truck_id: string;
  truck_brand: string;
  start_time: string;
  end_time: string;
  weekdays: number[];
  path: RoutePoint[];
};

const ROUTE_SELECT = `
  r.id,
  r.name,
  r.truck_id,
  t.brand AS truck_brand,
  to_char(r.start_time, 'HH24:MI') AS start_time,
  to_char(r.end_time, 'HH24:MI') AS end_time,
  (
    SELECT COALESCE(array_agg(rd.weekday ORDER BY rd.weekday), '{}')
    FROM route_day rd
    WHERE rd.route_id = r.id
  ) AS weekdays,
  (
    SELECT COALESCE(
      json_agg(
        json_build_object('lat', rp.lat, 'lng', rp.lng)
        ORDER BY rp.seq
      ),
      '[]'
    )
    FROM route_point rp
    WHERE rp.route_id = r.id
  ) AS path
`;

function normalizeRoute(route: HouseRoute): HouseRoute {
  return {
    ...route,
    weekdays: (route.weekdays ?? []).map((day) => Number(day)),
    path: (route.path ?? []).map((point) => ({
      lat: Number(point.lat),
      lng: Number(point.lng),
    })),
  };
}

export async function findRouteByHouseId(houseId: string) {
  const result = await query<HouseRoute>(
    `SELECT
       ${ROUTE_SELECT}
     FROM house h
     JOIN route r ON r.id = h.route_id
     JOIN truck t ON t.id = r.truck_id
     WHERE h.id = $1`,
    [houseId]
  );

  const route = result.rows[0];

  if (!route) {
    return null;
  }

  return normalizeRoute(route);
}

export async function findRoutesByTruckIds(truckIds: string[]) {
  if (truckIds.length === 0) {
    return [];
  }

  const result = await query<HouseRoute>(
    `SELECT
       ${ROUTE_SELECT}
     FROM route r
     JOIN truck t ON t.id = r.truck_id
     WHERE r.truck_id = ANY($1::uuid[])
     ORDER BY r.name`,
    [truckIds]
  );

  return result.rows.map(normalizeRoute);
}
