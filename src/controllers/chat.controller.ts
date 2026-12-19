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

const HELP_TEXT =
  'Puedo responder con los datos de tu casa: horario de recolección, si ya está fuera de horario, dónde va el camión de tu ruta, notificaciones, radio de alerta y rutas alternativas cerca.';

function normalizeText(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[¿?¡!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bogotaNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const weekdayName = parts.find((part) => part.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0');
  const minute = Number(
    parts.find((part) => part.type === 'minute')?.value ?? '0'
  );
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  return {
    weekday: weekdayMap[weekdayName] ?? 1,
    minutes: hour * 60 + minute,
  };
}

function formatDays(weekdays: number[]) {
  const labels = weekdays
    .map((day) => WEEKDAY_LABELS[day])
    .filter((label): label is string => Boolean(label));

  if (labels.length === 0) {
    return 'sin días asignados';
  }

  if (labels.length === 1) {
    return labels[0];
  }

  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

function formatTime(value: string) {
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return value;
  }

  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date
    .toLocaleTimeString('es-CO', {
      hour: 'numeric',
      minute: '2-digit',
    })
    .replace(/\.$/, '');
}

function minutesFromTime(value: string) {
  const [hourText, minuteText] = value.split(':');
  return Number(hourText) * 60 + Number(minuteText);
}

function formatDistance(distanceM: number | null) {
  if (distanceM === null) {
    return 'sin posición reciente';
  }

  if (distanceM < 1000) {
    return `${Math.round(distanceM)} m`;
  }

  return `${(distanceM / 1000).toFixed(2)} km`;
}

function formatRadius(radiusM: number) {
  return radiusM >= 1000 ? `${radiusM / 1000} km` : `${radiusM} m`;
}

function scheduleAnswer(route: HouseRoute) {
  const now = bogotaNow();
  const start = minutesFromTime(route.start_time);
  const end = minutesFromTime(route.end_time);
  const windowLabel = `${formatTime(route.start_time)} a ${formatTime(route.end_time)}`;
  const days = formatDays(route.weekdays);

  if (!route.weekdays.includes(now.weekday)) {
    return `Hoy no pasa el camión de tu ruta. ${route.name} recolecta ${days} de ${windowLabel}.`;
  }

  if (now.minutes < start) {
    return `Hoy sí pasa ${route.name}. El horario todavía no empieza: va de ${windowLabel}.`;
  }

  if (now.minutes > end) {
    return `El camión de tu ruta ya está fuera del horario. Hoy ${route.name} pasaba de ${windowLabel}.`;
  }

  return `Ahora estás dentro del horario de ${route.name}: ${days} de ${windowLabel}.`;
}

function includesAny(text: string, words: string[]) {
  return words.some((word) => text.includes(word));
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

  const text = normalizeText(message);
  const alertRadiusM = radiusForPriority(user.alert_priority);
  const route = await findRouteByHouseId(user.house_id);
  const trucks = await findLatestTruckPositionsForHouse(user.house_id);
  const notifications = await findRecentNotificationsByUserId(user.id);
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
  const routeTruck =
    trucks.find((truck) => truck.truck_id === route?.truck_id) ?? null;

  let answer = HELP_TEXT;

  if (includesAny(text, ['ayuda', 'que puedes', 'opciones', 'preguntas'])) {
    answer = HELP_TEXT;
  } else if (
    includesAny(text, [
      'fuera de horario',
      'fuera del horario',
      'ya paso',
      'ya paso el horario',
      'ya vino',
    ])
  ) {
    answer = route
      ? scheduleAnswer(route)
      : 'Esta casa aún no tiene ruta de recolección.';
  } else if (includesAny(text, ['alternativa', 'otro camion'])) {
    if (alternativeRoutes.length === 0) {
      answer =
        'Ahora no hay una ruta alternativa cerca. Solo se muestra cuando otro camión entra a tu radio de alerta.';
    } else {
      answer = `Hay ${alternativeRoutes.length === 1 ? 'una ruta alternativa cerca' : 'rutas alternativas cerca'}: ${alternativeRoutes
        .map((item) => `${item.name} · ${item.truck_brand}`)
        .join(', ')}.`;
    }
  } else if (includesAny(text, ['direccion', 'donde vivo', 'mi casa'])) {
    answer = `Tu casa está en ${user.address}.`;
  } else if (
    includesAny(text, ['donde', 'lejos', 'distancia', 'posicion', 'ubicacion'])
  ) {
    if (!routeTruck) {
      answer = 'Todavía no hay un camión asignado a tu ruta.';
    } else if (routeTruck.distance_m === null) {
      answer = `El camión de tu ruta es ${routeTruck.brand}, pero aún no tiene una posición GPS.`;
    } else {
      const nearby =
        Number(routeTruck.distance_m) <= alertRadiusM
          ? 'Ya está dentro de tu radio de alerta.'
          : 'Todavía está fuera de tu radio de alerta.';
      answer = `El camión de tu ruta (${routeTruck.brand}) está a ${formatDistance(Number(routeTruck.distance_m))} de tu casa. ${nearby}`;
    }
  } else if (
    includesAny(text, [
      'horario',
      'que dias',
      'cuando pasa',
      'a que hora',
      'dias pasa',
      'ruta',
    ])
  ) {
    answer = route
      ? `${route.name} pasa ${formatDays(route.weekdays)} de ${formatTime(route.start_time)} a ${formatTime(route.end_time)}. El camión asignado es ${route.truck_brand}.`
      : 'Esta casa aún no tiene ruta de recolección.';
  } else if (includesAny(text, ['camion'])) {
    if (!routeTruck) {
      answer = 'Todavía no hay un camión asignado a tu ruta.';
    } else if (routeTruck.distance_m === null) {
      answer = `El camión de tu ruta es ${routeTruck.brand}, pero aún no tiene una posición GPS.`;
    } else {
      const nearby =
        Number(routeTruck.distance_m) <= alertRadiusM
          ? 'Ya está dentro de tu radio de alerta.'
          : 'Todavía está fuera de tu radio de alerta.';
      answer = `El camión de tu ruta (${routeTruck.brand}) está a ${formatDistance(Number(routeTruck.distance_m))} de tu casa. ${nearby}`;
    }
  } else if (
    includesAny(text, ['notificacion', 'aviso', 'avisaron', 'me notific'])
  ) {
    if (notifications.length === 0) {
      answer = 'Aún no tienes notificaciones.';
    } else {
      const latest = notifications[0];
      answer = `Tienes ${notifications.length} ${notifications.length === 1 ? 'notificación reciente' : 'notificaciones recientes'}. La última dice: ${latest.message}`;
    }
  } else if (
    includesAny(text, ['radio', 'proximidad', 'alerta', 'avisarme'])
  ) {
    answer = `Tu alerta de proximidad está configurada a ${formatRadius(alertRadiusM)}. Te aviso cuando un camión entre a esa distancia de tu casa.`;
  }

  return reply.send({
    answer,
    suggestions: [
      '¿Qué días pasa el camión?',
      '¿Ya está fuera del horario?',
      '¿Dónde está el camión de mi ruta?',
      '¿Tengo notificaciones?',
    ],
  });
};
