import { FastifyInstance } from 'fastify';
import { getUserStatus, getUsers } from '../controllers/users.controller.js';

export async function usersRoutes(app: FastifyInstance) {
  app.get('/users', getUsers);
  app.get<{ Params: { id: string } }>('/users/:id/status', getUserStatus);
}
