import { FastifyInstance } from 'fastify';
import {
  generateDummyPositions,
  DummyPositionsQuery,
  GpsWebhookBody,
  receiveGpsWebhook,
} from "../controllers/positions.controller.js";

export async function positionsRoutes(app: FastifyInstance) {
  app.post<{ Body: GpsWebhookBody }>('/webhooks/gps', receiveGpsWebhook);
  app.post<{ Querystring: DummyPositionsQuery }>(
    '/positions/dummy',
    generateDummyPositions
  );
}

