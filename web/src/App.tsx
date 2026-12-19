import { useEffect, useMemo, useRef, useState } from 'react';
import MapView from './MapView';
import { parseHousePosition, shortTruckName } from './map';

type UserOption = {
  id: string;
  name: string;
  address: string;
};

type TruckStatus = {
  truck_id: string;
  brand: string;
  type: string;
  lat: number | null;
  lng: number | null;
  speed: number | null;
  created_at: string | null;
  distance_m: number | null;
  nearby: boolean;
};

type NotificationItem = {
  id: string;
  truck_id: string;
  lat: number;
  lng: number;
  distance_m: number;
  message: string;
  created_at: string;
};

type RoutePoint = {
  lat: number;
  lng: number;
};

type HouseRoute = {
  id: string;
  name: string;
  truck_id: string;
  truck_brand: string;
  start_time: string;
  end_time: string;
  weekdays: number[];
  path: RoutePoint[];
};

type UserStatus = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
  };
  house: {
    id: string;
    address: string;
    type: string;
    status: string;
    position: string | null;
    alert_priority: 'alta' | 'media' | 'baja';
    alert_radius_m: number;
  };
  route: HouseRoute | null;
  alternative_routes: HouseRoute[];
  trucks: TruckStatus[];
  nearest_truck: TruckStatus | null;
  notified: boolean;
  notifications: NotificationItem[];
};

const ALERT_DISTANCE_OPTIONS = [
  { id: 'baja', label: '500 m' },
  { id: 'media', label: '1 km' },
  { id: 'alta', label: '1.5 km' },
] as const;

function formatAlertRadius(radiusM: number) {
  if (radiusM >= 1000) {
    return `${radiusM / 1000} km`;
  }

  return `${radiusM} m`;
}

function formatDistance(distance: number | null) {
  if (distance === null) {
    return 'Sin posición';
  }

  if (distance < 1000) {
    return `${Math.round(distance)} m`;
  }

  return `${(distance / 1000).toFixed(2)} km`;
}

function formatClock(date = new Date()) {
  return date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCoordinate(value: number, positive: string, negative: string) {
  const hemisphere = value >= 0 ? positive : negative;
  return `${Math.abs(value).toFixed(4)}° ${hemisphere}`;
}

function estimateEtaMinutes(distanceM: number | null, speed: number | null) {
  if (distanceM === null) {
    return null;
  }

  const kmh = speed && speed > 3 ? speed : 18;
  return Math.max(1, Math.round((distanceM / 1000 / kmh) * 60));
}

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

function formatRouteDays(weekdays: number[]) {
  const labels = weekdays
    .map((day) => WEEKDAY_LABELS[day])
    .filter((label): label is string => Boolean(label));

  if (labels.length === 0) {
    return 'Sin días asignados';
  }

  if (labels.length === 1) {
    return labels[0];
  }

  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

function formatRouteTime(startTime: string) {
  const [hourText, minuteText] = startTime.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return startTime;
  }

  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date
    .toLocaleTimeString('es-CO', {
      hour: 'numeric',
      minute: '2-digit',
    })
    .replace(/\s/g, '\u00a0');
}

function minutesFromTime(value: string) {
  const [hourText, minuteText] = value.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return null;
  }

  return hour * 60 + minute;
}

function isoWeekday(date: Date) {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function routeScheduleAlert(route: HouseRoute, now: Date) {
  const startMinutes = minutesFromTime(route.start_time);
  const endMinutes = minutesFromTime(route.end_time);

  if (startMinutes === null || endMinutes === null) {
    return null;
  }

  const today = isoWeekday(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const windowLabel = `${formatRouteTime(route.start_time)} a ${formatRouteTime(route.end_time)}`;

  if (!route.weekdays.includes(today)) {
    return `El camión de tu ruta ya está fuera del horario. Hoy no pasa; recolecta ${formatRouteDays(route.weekdays)} de ${windowLabel}`;
  }

  if (nowMinutes < startMinutes) {
    return `El camión de tu ruta todavía no entra en horario. Hoy pasa de ${windowLabel}`;
  }

  if (nowMinutes > endMinutes) {
    return `El camión de tu ruta ya está fuera del horario. Hoy pasaba de ${windowLabel}`;
  }

  return null;
}

function formatNotificationTime(value: string) {
  return new Date(value).toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function seenStorageKey(userId: string) {
  return `cartago-notifications-seen-${userId}`;
}

function readSeenIds(userId: string) {
  try {
    const raw = window.localStorage.getItem(seenStorageKey(userId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [userId, setUserId] = useState('');
  const [status, setStatus] = useState<UserStatus | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [clock, setClock] = useState(formatClock());
  const [now, setNow] = useState(() => new Date());
  const [toast, setToast] = useState('');
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const notifyEnabledRef = useRef(notifyEnabled);
  notifyEnabledRef.current = notifyEnabled;

  useEffect(() => {
    const timer = window.setInterval(() => {
      const current = new Date();
      setNow(current);
      setClock(formatClock(current));
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch('/users')
      .then((response) => response.json())
      .then((data: { users: UserOption[] }) => {
        setUsers(data.users);
        if (data.users[0]) {
          setUserId(data.users[0].id);
        }
      })
      .catch(() => setError('No se pudieron cargar los usuarios'));
  }, []);

  useEffect(() => {
    if (!userId) {
      return;
    }

    let cancelled = false;
    setStatus(null);
    setConnected(false);
    setToast('');
    setHistoryOpen(false);
    setSeenIds(readSeenIds(userId));

    fetch(`/users/${userId}/status`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('status');
        }
        return response.json() as Promise<UserStatus>;
      })
      .then((data) => {
        if (!cancelled) {
          setStatus(data);
          setError('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('No se pudo cargar el estado del usuario');
        }
      });

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws?user_id=${userId}`);

    socket.addEventListener('open', () => setConnected(true));
    socket.addEventListener('close', () => setConnected(false));
    socket.addEventListener('message', (event) => {
      const payload = JSON.parse(event.data) as
        | { type: 'connected' }
        | {
            type: 'truck_position';
            truck: {
              truck_id: string;
              lat: number;
              lng: number;
              speed: number;
              created_at: string;
            };
          }
        | { type: 'notification'; notification: NotificationItem };

      if (payload.type === 'truck_position') {
        fetch(`/users/${userId}/status`)
          .then((response) => response.json())
          .then((data: UserStatus) => {
            if (!cancelled) {
              setStatus(data);
            }
          })
          .catch(() => undefined);
      }

      if (payload.type === 'notification' && notifyEnabledRef.current) {
        setToast(payload.notification.message);
        setStatus((current) => {
          if (!current) {
            return current;
          }

          const alreadyListed = current.notifications.some(
            (item) => item.id === payload.notification.id
          );

          return {
            ...current,
            notified: true,
            notifications: alreadyListed
              ? current.notifications
              : [payload.notification, ...current.notifications].slice(0, 10),
          };
        });
      }
    });

    return () => {
      cancelled = true;
      socket.close();
    };
  }, [userId]);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = window.setTimeout(() => setToast(''), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const housePoint = useMemo(
    () => parseHousePosition(status?.house.position ?? null),
    [status?.house.position]
  );
  const truckMarkers = useMemo(
    () =>
      (status?.trucks ?? [])
        .filter(
          (truck) =>
            truck.lat !== null &&
            truck.lng !== null &&
            (truck.nearby || truck.truck_id === status?.route?.truck_id)
        )
        .map((truck) => ({
          truck_id: truck.truck_id,
          brand: truck.brand,
          lat: truck.lat as number,
          lng: truck.lng as number,
        })),
    [status?.trucks, status?.route?.truck_id]
  );

  const notifyRadiusM = status?.house.alert_radius_m ?? 1000;
  const alertPriority = status?.house.alert_priority ?? 'media';

  const changePriority = (priority: 'alta' | 'media' | 'baja') => {
    if (!userId) {
      return;
    }

    fetch(`/users/${userId}/alert-priority`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ alert_priority: priority }),
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('priority');
        }
        return fetch(`/users/${userId}/status`);
      })
      .then((response) => response.json())
      .then((data: UserStatus) => {
        setStatus(data);
        setError('');
      })
      .catch(() => setError('No se pudo actualizar la prioridad de la casa'));
  };

  const notifications = status?.notifications ?? [];
  const unreadCount = notifications.filter(
    (item) => !seenIds.includes(item.id)
  ).length;

  const openHistory = () => {
    const ids = notifications.map((item) => item.id);
    setHistoryOpen(true);
    setSeenIds(ids);
    if (userId) {
      window.localStorage.setItem(seenStorageKey(userId), JSON.stringify(ids));
    }
  };

  const route = status?.route ?? null;
  const routePath = useMemo(() => route?.path ?? [], [route?.path]);
  const alternativeRoutes = useMemo(
    () => status?.alternative_routes ?? [],
    [status?.alternative_routes]
  );
  const routeTruck =
    (status?.trucks ?? []).find((truck) => truck.truck_id === route?.truck_id) ??
    null;
  const nearest = routeTruck ?? status?.nearest_truck ?? null;
  const nearestMarker =
    nearest &&
    nearest.lat != null &&
    nearest.lng != null &&
    (nearest.nearby || nearest.truck_id === route?.truck_id)
      ? {
          truck_id: nearest.truck_id,
          brand: nearest.brand,
          lat: nearest.lat,
          lng: nearest.lng,
        }
      : null;
  const arrived = (nearest?.distance_m ?? Number.POSITIVE_INFINITY) < 40;
  const eta = arrived
    ? 0
    : estimateEtaMinutes(nearest?.distance_m ?? null, nearest?.speed ?? null);
  const coords =
    nearest?.lat != null && nearest?.lng != null
      ? `${formatCoordinate(nearest.lat, 'N', 'S')}, ${formatCoordinate(nearest.lng, 'E', 'W')}`
      : 'Sin coordenadas';
  const scheduleAlert = route ? routeScheduleAlert(route, now) : null;

  return (
    <div className="stage">
      <div className="demo-bar">
        <p>Simulación: usuario final en el celular</p>
        <label>
          Entrar como
          <select value={userId} onChange={(event) => setUserId(event.target.value)}>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="phone">
        <div className="phone-notch" />
        <div className="status-bar">
          <span>{clock}</span>
          <span className="status-icons">{connected ? 'En vivo' : 'Sin señal'}</span>
        </div>

        <header className="app-header">
          <div className="brand">
            <span className="brand-mark">♻</span>
            <div>
              <strong>Cartago</strong>
              <p>Limpia & Sostenible</p>
            </div>
          </div>
          <button
            type="button"
            className="bell-button"
            onClick={openHistory}
            aria-label="Historial de notificaciones"
          >
            🔔
            {unreadCount > 0 ? <span className="bell-dot" /> : null}
          </button>
        </header>

        {error ? <p className="error">{error}</p> : null}

        <section className="trip-card">
          <div className="trip-top">
            <p>Coordenadas: {coords}</p>
            <span className={nearest?.lat != null ? 'route-pill' : 'route-pill idle'}>
              {nearest?.lat != null ? 'EN RUTA' : 'SIN RUTA'}
            </span>
          </div>
          <h1>
            {arrived
              ? 'El camión ya está en tu zona'
              : `Tiempo aprox: ${eta ? `${eta}:00 min` : '--:-- min'}`}
          </h1>
          <p className="muted">
            Camión de Recolección ·{' '}
            {nearest?.brand ? shortTruckName(nearest.brand) : 'Sin camión'} ·
            Cartago
          </p>
          <p className="muted">
            {status?.house.address ?? 'Sin dirección'} · Distancia:{' '}
            {formatDistance(nearest?.distance_m ?? null)}
          </p>
          <p className="route-schedule">
            {route
              ? `${route.name} · ${route.truck_brand} · Pasa ${formatRouteDays(route.weekdays)} de ${formatRouteTime(route.start_time)} a ${formatRouteTime(route.end_time)}`
              : 'Esta casa aún no tiene ruta de recolección'}
          </p>
          {scheduleAlert ? <p className="route-alert">{scheduleAlert}</p> : null}
          {alternativeRoutes.length > 0 ? (
            <p className="route-alternative">
              {alternativeRoutes.length === 1
                ? `Ruta alternativa cerca: ${alternativeRoutes[0].name} · ${alternativeRoutes[0].truck_brand}`
                : `Rutas alternativas cerca: ${alternativeRoutes
                    .map((item) => `${item.name} · ${item.truck_brand}`)
                    .join(', ')}`}
            </p>
          ) : null}
        </section>

        <section className="map-wrap">
          <MapView
            house={housePoint}
            trucks={truckMarkers}
            nearestTruck={nearestMarker}
            notifyRadiusM={notifyRadiusM}
            routePath={routePath}
            alternativeRoutes={alternativeRoutes}
          />
          {toast ? <div className="toast">{toast}</div> : null}

          <div className="proximity-card">
            <div className="proximity-row">
              <div className="proximity-icon">◉</div>
              <div>
                <strong>Alerta de Proximidad</strong>
                <p>Avisarme cuando esté a {formatAlertRadius(notifyRadiusM)}</p>
              </div>
              <button
                type="button"
                className={notifyEnabled ? 'switch on' : 'switch'}
                onClick={() => setNotifyEnabled((value) => !value)}
                aria-pressed={notifyEnabled}
              >
                <span />
              </button>
            </div>
            <div className="priority-options">
              {ALERT_DISTANCE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={
                    alertPriority === option.id ? 'priority active' : 'priority'
                  }
                  onClick={() => changePriority(option.id)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {historyOpen ? (
          <div className="history-sheet">
            <div className="history-head">
              <strong>Notificaciones</strong>
              <button type="button" onClick={() => setHistoryOpen(false)}>
                Cerrar
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="history-empty">Aún no hay notificaciones</p>
            ) : (
              <ul className="history-list">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <strong>{item.message}</strong>
                    <span>{formatNotificationTime(item.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        <nav className="tabbar">
          <button type="button" className="tab active">
            <span>🗺</span>
            Mapa
          </button>
          <button type="button" className="tab" disabled>
            <span>▣</span>
            Escáner IA
          </button>
          <button type="button" className="tab" disabled>
            <span>📍</span>
            Puntos
          </button>
          <button type="button" className="tab" disabled>
            <span>♻</span>
            Recogida Especial
          </button>
        </nav>
      </div>
    </div>
  );
}
