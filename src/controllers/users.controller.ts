import { FastifyReply, FastifyRequest } from 'fastify';
import { findUserStatusById, listUsers } from '../db/users.repository.js';
import { findLatestTruckPositionsForHouse } from '../db/trucks.repository.js';
import { findRecentNotificationsByUserId } from '../db/notifications.repository.js';

const NEARBY_RADIUS_METERS = 1500;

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

  const trucks = await findLatestTruckPositionsForHouse(user.house_id);
  const notifications = await findRecentNotificationsByUserId(user.id);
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
    },
    trucks: trucks.map((truck) => ({
      ...truck,
      distance_m: truck.distance_m === null ? null : Number(truck.distance_m),
      nearby:
        truck.distance_m !== null && Number(truck.distance_m) <= NEARBY_RADIUS_METERS,
    })),
    nearest_truck: nearestTruck
      ? {
          ...nearestTruck,
          distance_m: Number(nearestTruck.distance_m),
          nearby: Number(nearestTruck.distance_m) <= NEARBY_RADIUS_METERS,
        }
      : null,
    notified: notifications.length > 0,
    notifications,
  });
};
