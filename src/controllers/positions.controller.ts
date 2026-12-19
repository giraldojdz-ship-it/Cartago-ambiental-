import { FastifyReply, FastifyRequest } from 'fastify';

export interface DummyPositionsQuery {
  count?: string;
}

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
