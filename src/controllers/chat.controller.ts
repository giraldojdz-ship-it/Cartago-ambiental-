import { FastifyReply, FastifyRequest } from 'fastify';
import { findUserStatusById } from '../db/users.repository.js';
import { findLatestTruckPositionsForHouse } from '../db/trucks.repository.js';
import { findRecentNotificationsByUserId } from '../db/notifications.repository.js';
import {
  findRouteByHouseId,
  findRoutesByTruckIds,
  type HouseRoute,
} from '../db/routes.repository.js';
import { radiusForPriority } from '../db/houses.repository.js';
import { askLlm, isLlmConfigured } from '../llm/client.js';
import { answerPrompt } from '../llm/prompts/load.js';

const WEEKDAY_LABELS = [
  '',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
];

const SUGGESTIONS = [
  '¿Qué días pasa el camión?',
  '¿Ya está fuera del horario?',
  '¿Dónde está el camión de mi ruta?',
  '¿Tengo notificaciones?',
];

function bogotaNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  return {
    weekday: parts.find((part) => part.type === 'weekday')?.value ?? '',
    time: `${parts.find((part) => part.type === 'hour')?.value ?? '00'}:${
      parts.find((part) => part.type === 'minute')?.value ?? '00'
    }`,
    timezone: 'America/Bogota',
  };
}

function formatDays(weekdays: number[]) {
  return weekdays
    .map((day) => WEEKDAY_LABELS[day])
    .filter((label): label is string => Boolean(label));
}

function scheduleStatus(route: HouseRoute) {
  const now = bogotaNow();
  const weekdayMap: Record<string, number> = {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
    Sunday: 7,
  };
  const weekday = weekdayMap[now.weekday] ?? 1;
  const [hourText, minuteText] = now.time.split(':');
  const nowMinutes = Number(hourText) * 60 + Number(minuteText);
  const [startHour, startMinute] = route.start_time.split(':').map(Number);
  const [endHour, endMinute] = route.end_time.split(':').map(Number);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;

  if (!route.weekdays.includes(weekday)) {
    return 'hoy_no_pasa';
  }

  if (nowMinutes < start) {
    return 'aun_no_empieza';
  }

  if (nowMinutes > end) {
    return 'fuera_de_horario';
  }

  return 'en_horario';
}

async function loadHouseContext(
  user: NonNullable<Awaited<ReturnType<typeof findUserStatusById>>>
) {
  const alertRadiusM = radiusForPriority(user.alert_priority);
  const route = await findRouteByHouseId(user.house_id);
  const trucks = await findLatestTruckPositionsForHouse(user.house_id);
  const notifications = await findRecentNotificationsByUserId(user.id);
  const routeTruck =
    trucks.find((truck) => truck.truck_id === route?.truck_id) ?? null;
  const truckBrandById = new Map(trucks.map((truck) => [truck.truck_id, truck.brand]));
  const nearbyOtherTruckIds = trucks
    .filter(
      (truck) =>
        truck.distance_m !== null &&
        Number(truck.distance_m) <= alertRadiusM &&
        truck.truck_id !== route?.truck_id
    )
    .map((truck) => truck.truck_id);
  const alternativeRoutes = (
    await findRoutesByTruckIds(nearbyOtherTruckIds)
  ).filter((item) => item.id !== route?.id);

  return {
    now: bogotaNow(),
    user: { name: user.name },
    house: {
      address: user.address,
      alert_priority: user.alert_priority,
      alert_radius_m: alertRadiusM,
    },
    route: route
      ? {
          name: route.name,
          truck_brand: route.truck_brand,
          days: formatDays(route.weekdays),
          start_time: route.start_time,
          end_time: route.end_time,
          schedule_status: scheduleStatus(route),
        }
      : null,
    route_truck: routeTruck
      ? {
          brand: routeTruck.brand,
          distance_m:
            routeTruck.distance_m === null
              ? null
              : Math.round(Number(routeTruck.distance_m)),
          nearby:
            routeTruck.distance_m !== null &&
            Number(routeTruck.distance_m) <= alertRadiusM,
          speed: routeTruck.speed,
        }
      : null,
    alternative_routes: alternativeRoutes.map((item) => ({
      name: item.name,
      truck_brand: item.truck_brand,
    })),
    nearby_trucks: trucks
      .filter((truck) => truck.distance_m !== null)
      .map((truck) => ({
        brand: truck.brand,
        is_route_truck: truck.truck_id === route?.truck_id,
        distance_m: Math.round(Number(truck.distance_m)),
        nearby: Number(truck.distance_m) <= alertRadiusM,
      })),
    notifications: notifications.map((item) => ({
      truck_brand: truckBrandById.get(item.truck_id) ?? null,
      is_route_truck: item.truck_id === route?.truck_id,
      message: item.message,
      created_at: item.created_at,
    })),
  };
}

export const postUserChat = async (
  request: FastifyRequest<{
    Params: { id: string };
    Body: { message?: string };
  }>,
  reply: FastifyReply
) => {
  const user = await findUserStatusById(request.params.id);

  if (!user) {
    return reply.code(404).send({ error: 'usuario no existe' });
  }

  const message = request.body?.message?.trim() ?? '';

  if (!message) {
    return reply.code(400).send({ error: 'message es obligatorio' });
  }

  if (!isLlmConfigured()) {
    return reply.send({
      answer:
        'El chat con IA todavía no está configurado. Falta GROQ_API_KEY o GEMINI_API_KEY en el servidor.',
      suggestions: SUGGESTIONS,
    });
  }

  try {
    const data = await loadHouseContext(user);
    const answer = await askLlm([
      { role: 'system', content: answerPrompt },
      {
        role: 'user',
        content: `Pregunta: ${message}\nDatos:\n${JSON.stringify(data, null, 2)}\nResponde con una frase en español. No uses JSON.`,
      },
    ]);

    return reply.send({
      answer,
      suggestions: SUGGESTIONS,
    });
  } catch (error) {
    request.log.error(error);
    return reply.send({
      answer: 'No pude consultar el asistente ahora. Intenta de nuevo.',
      suggestions: SUGGESTIONS,
    });
  }
};
