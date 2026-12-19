import { FastifyReply, FastifyRequest } from 'fastify';
import { query } from '../db/index.js'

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
      const sql = created_at
        ? 'INSERT INTO truck_position (truck_id, lat, lng, speed, created_at) VALUES ($1, $2, $3, $4, $5)'
        : 'INSERT INTO truck_position (truck_id, lat, lng, speed) VALUES ($1, $2, $3, $4)';
  
      const params = created_at
        ? [truck_id, lat, lng, speed, created_at]
        : [truck_id, lat, lng, speed];
  
      await query(sql, params);
  
      return reply.code(201).send({ ok: true });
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


