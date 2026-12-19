import { FastifyReply, FastifyRequest } from 'fastify';
import { insertTruckPosition } from '../db/positions.repository.js';
import { findHousesWithinRadius } from '../db/houses.repository.js';
import { findUsersByHouseIds } from '../db/users.repository.js';
import { findTruckById } from '../db/trucks.repository.js';
import { createNotificationIfNeeded } from '../db/notifications.repository.js';
import { broadcast, sendToUser } from '../ws/hub.js';

export interface GpsWebhookBody {
  truck_id: string;
  lat: number;
  lng: number;
  speed?: number;
  created_at?: string;
}

export interface DummyPositionsQuery {
  count?: string;
}

export const receiveGpsWebhook = async (
  request: FastifyRequest<{ Body: GpsWebhookBody }>,
  reply: FastifyReply
) => {
  const { truck_id, lat, lng, speed = 0, created_at } = request.body;

  if (!truck_id || lat === undefined || lng === undefined) {
    return reply.code(400).send({ error: 'truck_id, lat y lng son obligatorios' });
  }

  try {
    await insertTruckPosition({ truck_id, lat, lng, speed, created_at });
    const truck = await findTruckById(truck_id);
    const truckName = truck?.brand ?? 'Camión';
    const houses = await findHousesWithinRadius(lat, lng);
    const users = await findUsersByHouseIds(houses.map((house) => house.id));

    const housesWithUsers = houses.map((house) => ({
      ...house,
      users: users.filter((user) => user.house_id === house.id),
    }));

    const notifications = [];

    for (const house of housesWithUsers) {
      for (const user of house.users) {
        const notification = await createNotificationIfNeeded({
          user_id: user.id,
          house_id: house.id,
          truck_id,
          lat,
          lng,
          distance_m: Number(house.distance_m),
          message: `${truckName} está a ${Math.round(Number(house.distance_m))} m de ${house.address}`,
        });

        if (notification) {
          notifications.push(notification);
          sendToUser(user.id, {
            type: 'notification',
            notification,
          });
        }
      }
    }

    broadcast({
      type: 'truck_position',
      truck: {
        truck_id,
        lat,
        lng,
        speed,
        created_at: created_at ?? new Date().toISOString(),
      },
    });

    return reply.code(201).send({ ok: true, houses: housesWithUsers, notifications });
  } catch (err: any) {
    if (err.code === '23503') {
      return reply.code(404).send({ error: 'truck_id no existe' });
    }
    request.log.error(err);
    return reply.code(500).send({ error: 'Error guardando posición GPS' });
  }
};

export const generateDummyPositions = async (
  request: FastifyRequest<{ Querystring: DummyPositionsQuery }>,
  reply: FastifyReply
) => {
  const count = Number(request.query.count) || 10;

  const baseLat = 4.7464;
  const baseLng = -75.9117;

  const positions = Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    device_id: `DEV-${100 + index}`,
    latitude: Number((baseLat + (Math.random() - 0.5) * 0.05).toFixed(6)),
    longitude: Number((baseLng + (Math.random() - 0.5) * 0.05).toFixed(6)),
    speed: Math.floor(Math.random() * 80),
    timestamp: new Date(Date.now() - index * 60000).toISOString(),
  }));

  return reply.code(201).send({
    generated: positions.length,
    data: positions,
  });
};
