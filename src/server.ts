import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import { positionsRoutes } from './routes/positions.routes.js';
import { usersRoutes } from './routes/users.routes.js';
import { wsRoutes } from './routes/ws.routes.js';

const app = Fastify({
  logger: true
});

app.get('/health', async () => {
  return { status: 'ok', message: 'Fastify + TypeScript funcionando' };
});

app.get('/', async () => {
  return { status: 'ok', message: 'Fastify + TypeScript funcionando' };
});

const start = async () => {
  try {
    await app.register(websocket);
    await app.register(positionsRoutes);
    await app.register(usersRoutes);
    await app.register(wsRoutes);
    await app.listen({ port: 3000, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};
start();
