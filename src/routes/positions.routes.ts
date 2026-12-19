import { FastifyInstance } from 'fastify';
import {
  generateDummyPositions,
  DummyPositionsQuery,
} from "../controllers/positions.controller.js";

export async function positionsRoutes(app: FastifyInstance) {
  app.post<{ Querystring: DummyPositionsQuery }>(
    '/positions/dummy',
    generateDummyPositions
  );
}