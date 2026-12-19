import Fastify from 'fastify';
import { positionsRoutes } from './routes/positions.routes.js';

const app = Fastify({
  logger: true
});

app.get('/', async (request, reply) => {
  return { status: 'ok', message: 'Fastify + TypeScript funcionando' };
});

app.register(positionsRoutes);

const start = async () => {
  try {
    await app.listen({ port: 3000, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};
start();