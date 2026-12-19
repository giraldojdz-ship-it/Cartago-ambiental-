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

type ChatMessage = {
  id: string;
  role: 'user' | 'bot';
  text: string;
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
  last_zone_visit_at: string | null;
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

const WEEKDAY_SHORT = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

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
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    weekday: 'short',
  }).format(date);
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };

  return weekdayMap[weekday] ?? 1;
}

function routeRunsToday(route: HouseRoute, now: Date) {
  return route.weekdays.includes(isoWeekday(now));
}

function routeScheduleAlert(route: HouseRoute, now: Date) {
  const startMinutes = minutesFromTime(route.start_time);
  const endMinutes = minutesFromTime(route.end_time);

  if (startMinutes === null || endMinutes === null) {
    return null;
  }

  const today = isoWeekday(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (!route.weekdays.includes(today)) {
    return {
      title: 'Hoy no pasa',
      detail: 'El camión de tu ruta está fuera de horario',
    };
  }

  if (nowMinutes < startMinutes) {
    return {
      title: 'Aún no empieza',
      detail: `Hoy recolecta de ${formatRouteTime(route.start_time)} a ${formatRouteTime(route.end_time)}`,
    };
  }

  if (nowMinutes > endMinutes) {
    return {
      title: 'Fuera de horario',
      detail: 'El camión de tu ruta ya terminó por hoy',
    };
  }

  return null;
}

function tripHeading(
  scheduleAlert: { title: string } | null,
  arrived: boolean,
  leftZoneToday: boolean,
  eta: number | null
) {
  if (scheduleAlert?.title === 'Hoy no pasa') {
    return 'Hoy no pasa el camión';
  }

  if (scheduleAlert?.title === 'Aún no empieza') {
    return 'Aún no empieza la recolección';
  }

  if (scheduleAlert) {
    return 'La recolección de hoy ya terminó';
  }

  if (arrived) {
    return 'El camión ya está en tu zona';
  }

  if (leftZoneToday) {
    return 'El camión ya pasó por tu zona';
  }

  return `Tiempo aprox: ${eta ? `${eta}:00 min` : '--:-- min'}`;
}

function formatNotificationTime(value: string) {
  return new Date(value).toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatVisitTime(value: string) {
  return new Date(value).toLocaleTimeString('es-CO', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function isSameBogotaDay(value: string, now: Date) {
  const day = (date: Date) =>
    date.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

  return day(new Date(value)) === day(now);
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
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const [notifyEnabled, setNotifyEnabled] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const notifyEnabledRef = useRef(notifyEnabled);
  const userIdRef = useRef(userId);
  const chatListRef = useRef<HTMLDivElement | null>(null);
  notifyEnabledRef.current = notifyEnabled;
  userIdRef.current = userId;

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
    setToast(null);
    setHistoryOpen(false);
    setChatOpen(false);
    setChatInput('');
    setChatMessages([]);
    setChatBusy(false);
    setSeenIds(readSeenIds(userId));

    fetch(`/users/${userId}/chat`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('chat');
        }
        return response.json() as Promise<{ messages: ChatMessage[] }>;
      })
      .then((data) => {
        if (!cancelled) {
          setChatMessages((current) => (current.length === 0 ? data.messages : current));
        }
      })
      .catch(() => undefined);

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
        setToast(payload.notification);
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

    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const list = chatListRef.current;
    if (!list || !chatOpen) {
      return;
    }

    list.scrollTop = list.scrollHeight;
  }, [chatMessages, chatOpen]);

  const housePoint = useMemo(
    () => parseHousePosition(status?.house.position ?? null),
    [status?.house.position]
  );
  const today = isoWeekday(now);
  const routeRuns = status?.route
    ? status.route.weekdays.includes(today)
    : false;
  const alternativeTruckIds = useMemo(
    () =>
      new Set(
        (status?.alternative_routes ?? [])
          .filter((item) => item.weekdays.includes(today))
          .map((item) => item.truck_id)
      ),
    [status?.alternative_routes, today]
  );
  const truckMarkers = useMemo(
    () =>
      (status?.trucks ?? [])
        .filter((truck) => {
          if (truck.lat === null || truck.lng === null) {
            return false;
          }

          if (truck.truck_id === status?.route?.truck_id) {
            return routeRuns;
          }

          return truck.nearby && alternativeTruckIds.has(truck.truck_id);
        })
        .map((truck) => ({
          truck_id: truck.truck_id,
          brand: truck.brand,
          lat: truck.lat as number,
          lng: truck.lng as number,
        })),
    [status?.trucks, status?.route?.truck_id, routeRuns, alternativeTruckIds]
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
    setChatOpen(false);
    setSeenIds(ids);
    if (userId) {
      window.localStorage.setItem(seenStorageKey(userId), JSON.stringify(ids));
    }
  };

  const sendChat = (text: string) => {
    const message = text.trim();

    if (!userId || !message || chatBusy) {
      return;
    }

    const requestUserId = userId;
    setChatBusy(true);
    setChatInput('');
    setChatMessages((current) => [
      ...current,
      { id: `user-${Date.now()}`, role: 'user', text: message },
    ]);

    fetch(`/users/${requestUserId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('chat');
        }
        return response.json() as Promise<{ answer: string }>;
      })
      .then((data) => {
        if (userIdRef.current !== requestUserId) {
          return;
        }

        setChatMessages((current) => [
          ...current,
          { id: `bot-${Date.now()}`, role: 'bot', text: data.answer },
        ]);
      })
      .catch(() => {
        if (userIdRef.current !== requestUserId) {
          return;
        }

        setChatMessages((current) => [
          ...current,
          {
            id: `bot-${Date.now()}`,
            role: 'bot',
            text: 'No pude consultar esa información ahora.',
          },
        ]);
      })
      .finally(() => {
        if (userIdRef.current === requestUserId) {
          setChatBusy(false);
        }
      });
  };

  const route = status?.route ?? null;
  const routePath = useMemo(() => route?.path ?? [], [route?.path]);
  const alternativeRoutes = useMemo(
    () =>
      (status?.alternative_routes ?? []).filter((item) =>
        item.weekdays.includes(isoWeekday(now))
      ),
    [status?.alternative_routes, now]
  );
  const routeTruck =
    (status?.trucks ?? []).find((truck) => truck.truck_id === route?.truck_id) ??
    null;
  const nearest = routeTruck ?? status?.nearest_truck ?? null;
  const showRouteTruck = !route || routeRunsToday(route, now);
  const nearestMarker =
    showRouteTruck &&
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
  const lastZoneVisitAt = status?.last_zone_visit_at ?? null;
  const leftZoneToday =
    Boolean(lastZoneVisitAt) &&
    isSameBogotaDay(lastZoneVisitAt as string, now) &&
    routeTruck?.nearby !== true;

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

        {toast ? (
          <div className="toast" role="status" key={toast.id}>
            <strong>
              {toast.message.includes('ruta alternativa')
                ? 'Ruta alternativa cerca'
                : 'Camión cerca'}
            </strong>
            <span>{toast.message}</span>
          </div>
        ) : null}

        {chatOpen ? (
          <section className="chat-sheet">
            <div className="history-head">
              <strong>Pregúntale a Cartago</strong>
            </div>
            <div className="chat-list" ref={chatListRef}>
              {chatMessages.length === 0 ? (
                <p className="history-empty">
                  Pregunta por los días, la basura, una dirección o las rutas.
                </p>
              ) : (
                chatMessages.map((item) => (
                  <p
                    key={item.id}
                    className={item.role === 'user' ? 'chat-bubble user' : 'chat-bubble bot'}
                  >
                    {item.text}
                  </p>
                ))
              )}
            </div>
            <div className="chat-suggestions">
              {[
                '¿Qué días pasa el camión?',
                '¿Puedo sacar la basura ya?',
                '¿Qué camión pasa por Calle 10?',
              ].map((question) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => sendChat(question)}
                  disabled={chatBusy}
                >
                  {question}
                </button>
              ))}
            </div>
            <form
              className="chat-form"
              onSubmit={(event) => {
                event.preventDefault();
                sendChat(chatInput);
              }}
            >
              <input
                value={chatInput}
                onChange={(event) => setChatInput(event.target.value)}
                placeholder="Escribe tu pregunta"
                disabled={chatBusy}
              />
              <button type="submit" disabled={chatBusy || !chatInput.trim()}>
                Enviar
              </button>
            </form>
          </section>
        ) : (
          <>
        <section className="trip-card">
          <div className="trip-top">
            <p>{showRouteTruck ? `Coordenadas: ${coords}` : status?.house.address ?? 'Sin dirección'}</p>
            <span
              className={
                nearest?.lat != null && !scheduleAlert
                  ? 'route-pill'
                  : 'route-pill idle'
              }
            >
              {scheduleAlert
                ? scheduleAlert.title === 'Hoy no pasa'
                  ? 'HOY NO PASA'
                  : 'FUERA DE HORARIO'
                : nearest?.lat != null
                  ? 'EN RUTA'
                  : 'SIN RUTA'}
            </span>
          </div>
          <h1>{tripHeading(scheduleAlert, arrived, leftZoneToday, eta)}</h1>
          {showRouteTruck ? (
            <p className="muted">
              Camión de Recolección ·{' '}
              {nearest?.brand ? shortTruckName(nearest.brand) : 'Sin camión'} ·
              Cartago
            </p>
          ) : null}
          <p className="muted">
            {status?.house.address ?? 'Sin dirección'}
            {showRouteTruck
              ? ` · Distancia: ${formatDistance(nearest?.distance_m ?? null)}`
              : ''}
          </p>
          {route ? (
            <div className="route-panel">
              <div className="route-panel-top">
                <div>
                  <strong>{route.name}</strong>
                  {showRouteTruck ? (
                    <p>{shortTruckName(route.truck_brand)}</p>
                  ) : null}
                </div>
                <span className="route-hours">
                  {formatRouteTime(route.start_time)} – {formatRouteTime(route.end_time)}
                </span>
              </div>
              <div className="day-chips">
                {WEEKDAY_SHORT.slice(1).map((label, index) => {
                  const day = index + 1;
                  const active = route.weekdays.includes(day);
                  return (
                    <span
                      key={label}
                      className={active ? 'day-chip on' : 'day-chip'}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="muted">Esta casa aún no tiene ruta de recolección</p>
          )}
          {leftZoneToday && lastZoneVisitAt && !scheduleAlert ? (
            <div className="visit-banner">
              <strong>Ya estuvo en tu zona</strong>
              <span>Última vez a las {formatVisitTime(lastZoneVisitAt)}</span>
            </div>
          ) : null}
          {scheduleAlert ? (
            <div className="schedule-banner">
              <strong>{scheduleAlert.title}</strong>
              <span>{scheduleAlert.detail}</span>
            </div>
          ) : null}
          {alternativeRoutes.length > 0 ? (
            <div className="alt-route-card">
              <span>Cerca ahora</span>
              <strong>
                {alternativeRoutes
                  .map(
                    (item) =>
                      `${item.name} · ${shortTruckName(item.truck_brand)}`
                  )
                  .join(' · ')}
              </strong>
            </div>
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
        </section>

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
          </>
        )}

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
          <button
            type="button"
            className={chatOpen ? 'tab' : 'tab active'}
            onClick={() => {
              setChatOpen(false);
              setHistoryOpen(false);
            }}
          >
            <span>🗺</span>
            Mapa
          </button>
          <button
            type="button"
            className={chatOpen ? 'tab active' : 'tab'}
            onClick={() => {
              setHistoryOpen(false);
              setChatOpen(true);
            }}
          >
            <span>💬</span>
            Chat
          </button>
        </nav>
      </div>
    </div>
  );
}
