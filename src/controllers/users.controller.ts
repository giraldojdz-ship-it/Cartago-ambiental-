import { FastifyReply, FastifyRequest } from 'fastify';
import { findUserStatusById, listUsers } from '../db/users.repository.js';
import { findLatestTruckPositionsForHouse } from '../db/trucks.repository.js';
import { findRecentNotificationsByUserId } from '../db/notifications.repository.js';
import {
  findRouteByHouseId,
  findRoutesByTruckIds,
} from '../db/routes.repository.js';
import {
  isAlertPriority,
  radiusForPriority,
  updateHouseAlertPriority,
} from '../db/houses.repository.js';

export const getUsers = async (
  _request: FastifyRequest,
  reply: FastifyReply
) => {
  const users = await listUsers();
  return reply.send({ users });
};

export const getUserStatus = async (
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) => {
  const user = await findUserStatusById(request.params.id);

  if (!user) {
    return reply.code(404).send({ error: 'usuario no existe' });
  }

  const alertRadiusM = radiusForPriority(user.alert_priority);
  const trucks = await findLatestTruckPositionsForHouse(user.house_id);
  const notifications = await findRecentNotificationsByUserId(user.id);
  const route = await findRouteByHouseId(user.house_id);
  const nearbyOtherTruckIds = trucks
    .filter(
      (truck) =>
        truck.distance_m !== null &&
        Number(truck.distance_m) <= alertRadiusM &&
        truck.truck_id !== route?.truck_id
    )
    .map((truck) => truck.truck_id);
  const alternativeRoutes = (
    await findRoutesByTruckIds(nearbyOtherTruckIds)
  ).filter((item) => item.id !== route?.id);
  const nearestTruck = trucks
    .filter((truck) => truck.distance_m !== null)
    .sort((a, b) => Number(a.distance_m) - Number(b.distance_m))[0] ?? null;

  return reply.send({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
    },
    house: {
      id: user.house_id,
      address: user.address,
      type: user.house_type,
      status: user.house_status,
      position: user.house_position,
      alert_priority: user.alert_priority,
      alert_radius_m: alertRadiusM,
    },
    route,
    alternative_routes: alternativeRoutes,
    trucks: trucks.map((truck) => ({
      ...truck,
      distance_m: truck.distance_m === null ? null : Number(truck.distance_m),
      nearby:
        truck.distance_m !== null && Number(truck.distance_m) <= alertRadiusM,
    })),
    nearest_truck: nearestTruck
      ? {
          ...nearestTruck,
          distance_m: Number(nearestTruck.distance_m),
          nearby: Number(nearestTruck.distance_m) <= alertRadiusM,
        }
      : null,
    notified: notifications.length > 0,
    notifications,
  });
};

export const updateUserHouseAlertPriority = async (
  request: FastifyRequest<{
    Params: { id: string };
    Body: { alert_priority?: string };
  }>,
  reply: FastifyReply
) => {
  const user = await findUserStatusById(request.params.id);

  if (!user) {
    return reply.code(404).send({ error: 'usuario no existe' });
  }

  const alertPriority = request.body?.alert_priority ?? '';

  if (!isAlertPriority(alertPriority)) {
    return reply.code(400).send({
      error: 'alert_priority debe ser alta, media o baja',
    });
  }

  const house = await updateHouseAlertPriority(user.house_id, alertPriority);

  return reply.send({ house });
};
