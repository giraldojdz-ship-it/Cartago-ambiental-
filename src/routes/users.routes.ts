import { FastifyInstance } from 'fastify';
import {
  getUserStatus,
  getUsers,
  updateUserHouseAlertPriority,
} from '../controllers/users.controller.js';
import { getUserChat, postUserChat } from '../controllers/chat.controller.js';

export async function usersRoutes(app: FastifyInstance) {
  app.get('/users', getUsers);
  app.get<{ Params: { id: string } }>('/users/:id/status', getUserStatus);
  app.patch<{
    Params: { id: string };
    Body: { alert_priority?: string };
  }>('/users/:id/alert-priority', updateUserHouseAlertPriority);
  app.get<{ Params: { id: string } }>('/users/:id/chat', getUserChat);
  app.post<{
    Params: { id: string };
    Body: { message?: string };
  }>('/users/:id/chat', postUserChat);
}
