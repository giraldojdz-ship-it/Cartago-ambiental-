import { FastifyReply, FastifyRequest } from 'fastify';
import { findUserStatusById } from '../db/users.repository.js';
import {
  createChatMessage,
  listChatMessagesByUserId,
  type ChatMessageRow,
} from '../db/chat.repository.js';
import {
  findLatestTruckCatalog,
  findLatestTruckPositionsForHouse,
} from '../db/trucks.repository.js';
import { findRecentNotificationsByUserId } from '../db/notifications.repository.js';
import { findRecentTruckPositionsForHouse } from '../db/positions.repository.js';
import {
  findRouteByHouseId,
  findRoutesByTruckIds,
  findRoutesNearGeometry,
  listRoutesCatalog,
  type HouseRoute,
} from '../db/routes.repository.js';
import { radiusForPriority } from '../db/houses.repository.js';
import { geocodeAskedPlace } from '../geo/geocode.js';
import { askLlm, isLlmConfigured } from '../llm/client.js';
import { answerPrompt, intentPrompt } from '../llm/prompts/load.js';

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
  '¿Puedo sacar la basura ya?',
  '¿Qué camión pasa por Calle 10?',
  '¿Qué rutas hay el martes?',
];

type ChatIntentName = 'casa' | 'direccion' | 'rutas' | 'camion' | 'ayuda';

type ChatClassification = {
  intent: ChatIntentName;
  place: string | null;
  day: string | null;
  truck: string | null;
  route: string | null;
};

const ARRIVED_M = 40;
const GPS_STALE_MINUTES = 20;
const PASS_NEAR_M = 80;
const ROUTE_COVER_RADIUS_M = 150;
const CHAT_HISTORY_LIMIT = 50;
const CHAT_LLM_HISTORY_LIMIT = 8;

type ScheduleStatus =
  | 'hoy_no_pasa'
  | 'aun_no_empieza'
  | 'fuera_de_horario'
  | 'en_horario';

function bogotaNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'long',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  const day = parts.find((part) => part.type === 'day')?.value ?? '';

  return {
    weekday: parts.find((part) => part.type === 'weekday')?.value ?? '',
    date: `${year}-${month}-${day}`,
    time: `${parts.find((part) => part.type === 'hour')?.value ?? '00'}:${
      parts.find((part) => part.type === 'minute')?.value ?? '00'
    }`,
    timezone: 'America/Bogota',
  };
}

function bogotaDate(value: string | Date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value));
}

function minutesAgo(value: string | Date | null) {
  if (!value) {
    return null;
  }

  return Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 60000));
}

function weekdayNumber(weekday: string) {
  const weekdayMap: Record<string, number> = {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
    Sunday: 7,
  };

  return weekdayMap[weekday] ?? 1;
}

function minutesFromTime(value: string) {
  const [hourText, minuteText] = value.split(':');
  return Number(hourText) * 60 + Number(minuteText);
}

function formatDays(weekdays: number[]) {
  return weekdays
    .map((day) => WEEKDAY_LABELS[day])
    .filter((label): label is string => Boolean(label));
}

function scheduleStatus(route: HouseRoute, now = bogotaNow()): ScheduleStatus {
  const weekday = weekdayNumber(now.weekday);
  const nowMinutes = minutesFromTime(now.time);
  const start = minutesFromTime(route.start_time);
  const end = minutesFromTime(route.end_time);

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

function nextCollection(route: HouseRoute, now = bogotaNow()) {
  const weekday = weekdayNumber(now.weekday);
  const status = scheduleStatus(route, now);

  if (status === 'en_horario' || status === 'aun_no_empieza') {
    return {
      day: WEEKDAY_LABELS[weekday],
      is_today: true,
      in_days: 0,
      start_time: route.start_time,
      end_time: route.end_time,
    };
  }

  for (let offset = 1; offset <= 7; offset += 1) {
    const day = ((weekday - 1 + offset) % 7) + 1;

    if (route.weekdays.includes(day)) {
      return {
        day: WEEKDAY_LABELS[day],
        is_today: false,
        in_days: offset,
        start_time: route.start_time,
        end_time: route.end_time,
      };
    }
  }

  return null;
}

function estimateEtaMinutes(distanceM: number | null, speed: number | null) {
  if (distanceM === null) {
    return null;
  }

  if (distanceM < ARRIVED_M) {
    return 0;
  }

  const kmh = speed && speed > 3 ? speed : 18;
  return Math.max(1, Math.round((distanceM / 1000 / kmh) * 60));
}

function movementFromDistances(distances: number[]) {
  if (distances.length < 2) {
    return 'desconocido';
  }

  const current = distances[0];
  const previous = distances[1];

  if (current < previous - 30) {
    return 'acercandose';
  }

  if (current > previous + 30) {
    return 'alejandose';
  }

  return 'quieto';
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9# ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function questionMentions(question: string, value: string) {
  const needle = normalizeText(value);
  return needle.length >= 4 && normalizeText(question).includes(needle);
}

function isChatIntent(value: unknown): value is ChatIntentName {
  return (
    value === 'casa' ||
    value === 'direccion' ||
    value === 'rutas' ||
    value === 'camion' ||
    value === 'ayuda'
  );
}

function parseClassification(raw: string): ChatClassification {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');

  if (start === -1 || end === -1 || end <= start) {
    throw new Error('La clasificación no es JSON');
  }

  const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<ChatClassification>;

  if (!isChatIntent(parsed.intent)) {
    throw new Error('Intent inválido');
  }

  return {
    intent: parsed.intent,
    place: parsed.place?.trim() || null,
    day: parsed.day?.trim() || null,
    truck: parsed.truck?.trim() || null,
    route: parsed.route?.trim() || null,
  };
}

function formatChatHistory(messages: ChatMessageRow[]) {
  return messages
    .map((item) => `${item.role === 'user' ? 'Usuario' : 'Asistente'}: ${item.text}`)
    .join('\n');
}

function withChatHistory(history: ChatMessageRow[], question: string) {
  if (history.length === 0) {
    return question;
  }

  return `Historial:\n${formatChatHistory(history)}\nPregunta actual: ${question}`;
}

async function classifyQuestion(question: string, history: ChatMessageRow[]) {
  const raw = await askLlm([
    { role: 'system', content: intentPrompt },
    { role: 'user', content: withChatHistory(history, question) },
  ]);

  return parseClassification(raw);
}

function publicChatMessage(message: ChatMessageRow) {
  return {
    id: message.id,
    role: message.role,
    text: message.text,
  };
}

async function saveChatTurn(userId: string, role: 'user' | 'bot', text: string) {
  return createChatMessage({ user_id: userId, role, text });
}

function pointGeojson(lat: number, lng: number) {
  return {
    type: 'Point',
    coordinates: [lng, lat],
  };
}

async function resolveAskedPlace(place: string | null) {
  const query = place?.trim() || '';

  if (!query) {
    return {
      query: null,
      found: false,
      radius_m: ROUTE_COVER_RADIUS_M,
      routes: [],
    };
  }

  let places: Awaited<ReturnType<typeof geocodeAskedPlace>> = [];

  try {
    places = await geocodeAskedPlace(query);
  } catch {
    places = [];
  }

  if (places.length === 0) {
    return {
      query,
      found: false,
      radius_m: ROUTE_COVER_RADIUS_M,
      routes: [],
    };
  }

  const routesByName = new Map<
    string,
    {
      name: string;
      truck_brand: string;
      days: string[];
      start_time: string;
      end_time: string;
      distance_m: number;
    }
  >();

  for (const place of places) {
    if (!place) {
      continue;
    }

    const geometry = place.geojson ?? pointGeojson(place.lat, place.lng);
    const nearbyRoutes = await findRoutesNearGeometry(
      geometry,
      ROUTE_COVER_RADIUS_M
    );

    for (const route of nearbyRoutes) {
      const current = routesByName.get(route.name);
      const distanceM = Math.round(route.distance_m);

      if (!current || distanceM < current.distance_m) {
        routesByName.set(route.name, {
          name: route.name,
          truck_brand: route.truck_brand,
          days: formatDays(route.weekdays),
          start_time: route.start_time,
          end_time: route.end_time,
          distance_m: distanceM,
        });
      }
    }
  }

  return {
    query,
    found: true,
    radius_m: ROUTE_COVER_RADIUS_M,
    routes: [...routesByName.values()].sort(
      (left, right) => left.distance_m - right.distance_m
    ),
  };
}

type ChatUser = NonNullable<Awaited<ReturnType<typeof findUserStatusById>>>;
type BogotaNow = ReturnType<typeof bogotaNow>;

function chatBase(user: ChatUser, classification: ChatClassification, now: BogotaNow) {
  return {
    intent: classification.intent,
    now,
    user: { name: user.name },
  };
}

function putOutTrashAdvice(input: {
  hasRoute: boolean;
  status: ScheduleStatus | null;
  likelyAlreadyPassed: boolean;
  arrived: boolean;
  nearby: boolean;
}) {
  if (!input.hasRoute || !input.status) {
    return 'desconocido';
  }

  if (input.status === 'hoy_no_pasa' || input.status === 'fuera_de_horario') {
    return 'ya_no';
  }

  if (input.status === 'aun_no_empieza') {
    return 'espera';
  }

  if (input.likelyAlreadyPassed && !input.arrived && !input.nearby) {
    return 'ya_no';
  }

  return 'si_ahora';
}

function loadHelpContext(
  user: ChatUser,
  classification: ChatClassification,
  now: BogotaNow
) {
  return {
    ...chatBase(user, classification, now),
    house: { address: user.address },
  };
}

async function loadAddressContext(
  user: ChatUser,
  classification: ChatClassification,
  now: BogotaNow
) {
  return {
    ...chatBase(user, classification, now),
    asked: {
      place: await resolveAskedPlace(classification.place),
    },
  };
}

async function loadRoutesContext(
  user: ChatUser,
  classification: ChatClassification,
  now: BogotaNow
) {
  const routes = await listRoutesCatalog();
  const askedDay = classification.day ? normalizeText(classification.day) : null;
  const askedRoutes = routes.filter((item) => {
    if (
      classification.route &&
      !questionMentions(item.name, classification.route)
    ) {
      return false;
    }

    if (!askedDay) {
      return true;
    }

    return formatDays(item.weekdays).some(
      (day) => normalizeText(day) === askedDay
    );
  });

  return {
    ...chatBase(user, classification, now),
    asked: {
      routes: askedRoutes.map((item) => ({
        name: item.name,
        truck_brand: item.truck_brand,
        days: formatDays(item.weekdays),
        start_time: item.start_time,
        end_time: item.end_time,
      })),
    },
  };
}

async function loadTruckContext(
  user: ChatUser,
  classification: ChatClassification,
  now: BogotaNow
) {
  const cityTrucks = await findLatestTruckCatalog();
  const askedTrucks = cityTrucks.filter((truck) =>
    classification.truck
      ? questionMentions(truck.brand, classification.truck) ||
        questionMentions(classification.truck, truck.brand)
      : true
  );

  return {
    ...chatBase(user, classification, now),
    asked: {
      trucks: askedTrucks.map((truck) => ({
        brand: truck.brand,
        nearest_address: truck.nearest_address,
        nearest_distance_m:
          truck.nearest_distance_m === null
            ? null
            : Math.round(truck.nearest_distance_m),
        last_seen_minutes_ago: minutesAgo(truck.created_at),
      })),
    },
  };
}

function collectionWindow(route: HouseRoute, status: ScheduleStatus, now: BogotaNow) {
  const nowMinutes = minutesFromTime(now.time);
  const startMinutes = minutesFromTime(route.start_time);
  const endMinutes = minutesFromTime(route.end_time);

  return {
    today_is_collection_day: status !== 'hoy_no_pasa',
    minutes_until_start:
      status === 'aun_no_empieza' ? startMinutes - nowMinutes : null,
    minutes_until_end: status === 'en_horario' ? endMinutes - nowMinutes : null,
    next: nextCollection(route, now),
  };
}

function alreadyPassed(input: {
  arrived: boolean;
  nearby: boolean;
  closestRecentM: number | null;
  alertRadiusM: number;
  distanceM: number | null;
  movement: string;
  lastAlertDistanceM: number | null;
}) {
  return (
    !input.arrived &&
    !input.nearby &&
    ((input.closestRecentM !== null &&
      input.closestRecentM <= Math.max(PASS_NEAR_M, input.alertRadiusM) &&
      input.distanceM !== null &&
      input.distanceM > input.closestRecentM + 50 &&
      input.movement === 'alejandose') ||
      (input.lastAlertDistanceM !== null &&
        input.distanceM !== null &&
        input.distanceM > input.lastAlertDistanceM + 50))
  );
}

async function loadHouseContext(
  user: ChatUser,
  classification: ChatClassification,
  now: BogotaNow
) {
  const alertRadiusM = radiusForPriority(user.alert_priority);
  const route = await findRouteByHouseId(user.house_id);
  const trucks = await findLatestTruckPositionsForHouse(user.house_id);
  const notifications = await findRecentNotificationsByUserId(user.id);
  const routeTruck =
    trucks.find((truck) => truck.truck_id === route?.truck_id) ?? null;
  const recentRoutePositions = route
    ? await findRecentTruckPositionsForHouse(user.house_id, route.truck_id)
    : [];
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
  const status = route ? scheduleStatus(route, now) : null;
  const distanceM =
    routeTruck?.distance_m === null || routeTruck?.distance_m === undefined
      ? null
      : Math.round(Number(routeTruck.distance_m));
  const nearby = distanceM !== null && distanceM <= alertRadiusM;
  const arrived = distanceM !== null && distanceM < ARRIVED_M;
  const lastSeenMinutes = minutesAgo(routeTruck?.created_at ?? null);
  const distances = recentRoutePositions
    .map((position) => position.distance_m)
    .filter((distance): distance is number => distance !== null)
    .map((distance) => Math.round(distance));
  const closestRecentM = distances.length > 0 ? Math.min(...distances) : null;
  const closestRecent = recentRoutePositions.find(
    (position) =>
      position.distance_m !== null &&
      Math.round(position.distance_m) === closestRecentM
  );
  const movement = movementFromDistances(distances);
  const routeNotificationsToday = notifications.filter(
    (item) =>
      item.truck_id === route?.truck_id && bogotaDate(item.created_at) === now.date
  );
  const lastRouteNotification = routeNotificationsToday[0] ?? null;
  const likelyAlreadyPassed = alreadyPassed({
    arrived,
    nearby,
    closestRecentM,
    alertRadiusM,
    distanceM,
    movement,
    lastAlertDistanceM: lastRouteNotification
      ? Number(lastRouteNotification.distance_m)
      : null,
  });

  return {
    ...chatBase(user, classification, now),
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
          schedule_status: status,
        }
      : null,
    collection: route && status ? collectionWindow(route, status, now) : null,
    route_truck: routeTruck
      ? {
          brand: routeTruck.brand,
          distance_m: distanceM,
          nearby,
          arrived,
          speed: routeTruck.speed,
          eta_min: estimateEtaMinutes(distanceM, routeTruck.speed),
          last_seen_minutes_ago: lastSeenMinutes,
          gps_stale:
            lastSeenMinutes !== null && lastSeenMinutes > GPS_STALE_MINUTES,
          movement,
        }
      : null,
    visit: {
      closest_recent_m: closestRecentM,
      closest_recent_minutes_ago: minutesAgo(closestRecent?.created_at ?? null),
      alerted_today: routeNotificationsToday.length > 0,
      last_route_alert_minutes_ago: minutesAgo(
        lastRouteNotification?.created_at ?? null
      ),
      last_route_alert_distance_m: lastRouteNotification
        ? Math.round(Number(lastRouteNotification.distance_m))
        : null,
      likely_already_passed: likelyAlreadyPassed,
    },
    advice: {
      put_out_trash: putOutTrashAdvice({
        hasRoute: Boolean(route),
        status,
        likelyAlreadyPassed,
        arrived,
        nearby,
      }),
    },
    alternative_routes: alternativeRoutes.map((item) => ({
      name: item.name,
      truck_brand: item.truck_brand,
    })),
    nearby_trucks: trucks
      .filter(
        (truck) =>
          truck.distance_m !== null &&
          (truck.truck_id === route?.truck_id ||
            Number(truck.distance_m) <= alertRadiusM)
      )
      .map((truck) => ({
        brand: truck.brand,
        is_route_truck: truck.truck_id === route?.truck_id,
        distance_m: Math.round(Number(truck.distance_m)),
        nearby: Number(truck.distance_m) <= alertRadiusM,
      })),
    notifications: notifications.slice(0, 5).map((item) => ({
      truck_brand: truckBrandById.get(item.truck_id) ?? null,
      is_route_truck: item.truck_id === route?.truck_id,
      message: item.message,
      minutes_ago: minutesAgo(item.created_at),
    })),
  };
}

async function loadChatContext(user: ChatUser, classification: ChatClassification) {
  const now = bogotaNow();

  if (classification.intent === 'ayuda') {
    return loadHelpContext(user, classification, now);
  }

  if (classification.intent === 'direccion') {
    return loadAddressContext(user, classification, now);
  }

  if (classification.intent === 'rutas') {
    return loadRoutesContext(user, classification, now);
  }

  if (classification.intent === 'camion') {
    return loadTruckContext(user, classification, now);
  }

  return loadHouseContext(user, classification, now);
}

export const getUserChat = async (
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply
) => {
  const user = await findUserStatusById(request.params.id);

  if (!user) {
    return reply.code(404).send({ error: 'usuario no existe' });
  }

  const messages = await listChatMessagesByUserId(user.id, CHAT_HISTORY_LIMIT);

  return reply.send({
    messages: messages.map(publicChatMessage),
  });
};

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

  const history = await listChatMessagesByUserId(user.id, CHAT_LLM_HISTORY_LIMIT);
  await saveChatTurn(user.id, 'user', message);

  let answer =
    'El chat con IA todavía no está configurado. Falta GROQ_API_KEY o GEMINI_API_KEY en el servidor.';

  if (isLlmConfigured()) {
    try {
      const classification = await classifyQuestion(message, history);
      const data = await loadChatContext(user, classification);
      const historyBlock =
        history.length === 0 ? '' : `Historial:\n${formatChatHistory(history)}\n`;
      answer = await askLlm([
        { role: 'system', content: answerPrompt },
        {
          role: 'user',
          content: `${historyBlock}Pregunta: ${message}\nDatos:\n${JSON.stringify(data)}\nResponde en 1 a 3 frases en español. Interpreta y di qué hacer. No uses JSON.`,
        },
      ]);
    } catch (error) {
      request.log.error(error);
      answer = 'No pude consultar el asistente ahora. Intenta de nuevo.';
    }
  }

  await saveChatTurn(user.id, 'bot', answer);

  return reply.send({
    answer,
    suggestions: SUGGESTIONS,
  });
};
