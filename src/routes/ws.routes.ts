import { FastifyInstance } from 'fastify';
import { addUserSocket, removeUserSocket } from '../ws/hub.js';
import { findUserStatusById } from '../db/users.repository.js';

export async function wsRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { user_id?: string } }>(
    '/ws',
    { websocket: true },
    async (socket, request) => {
      const userId = request.query.user_id;

      if (!userId) {
        socket.close(1008, 'user_id es obligatorio');
        return;
      }

      const user = await findUserStatusById(userId);
      if (!user) {
        socket.close(1008, 'usuario no existe');
        return;
      }

      addUserSocket(userId, socket);
      socket.send(JSON.stringify({ type: 'connected', user_id: userId }));

      socket.on('close', () => {
        removeUserSocket(userId, socket);
      });
    }
  );
}
