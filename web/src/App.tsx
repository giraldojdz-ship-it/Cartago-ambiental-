import { useEffect, useMemo, useState } from 'react';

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
  };
  trucks: TruckStatus[];
  nearest_truck: TruckStatus | null;
  notified: boolean;
  notifications: NotificationItem[];
};

function formatDistance(distance: number | null) {
  if (distance === null) {
    return 'Sin posición';
  }

  if (distance < 1000) {
    return `${Math.round(distance)} m`;
  }

  return `${(distance / 1000).toFixed(2)} km`;
}

export default function App() {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [userId, setUserId] = useState('');
  const [status, setStatus] = useState<UserStatus | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');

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
        setStatus((current) => {
          if (!current) {
            return current;
          }

          const trucks = current.trucks.map((truck) => {
            if (truck.truck_id !== payload.truck.truck_id) {
              return truck;
            }

            return {
              ...truck,
              lat: payload.truck.lat,
              lng: payload.truck.lng,
              speed: payload.truck.speed,
              created_at: payload.truck.created_at,
            };
          });

          return {
            ...current,
            trucks,
            nearest_truck:
              trucks.find((truck) => truck.truck_id === payload.truck.truck_id) ??
              current.nearest_truck,
          };
        });

        fetch(`/users/${userId}/status`)
          .then((response) => response.json())
          .then((data: UserStatus) => {
            if (!cancelled) {
              setStatus(data);
            }
          })
          .catch(() => undefined);
      }

      if (payload.type === 'notification') {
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

  const selectedUser = useMemo(
    () => users.find((user) => user.id === userId) ?? null,
    [users, userId]
  );

  return (
    <main className="page">
      <header className="header">
        <div>
          <p className="eyebrow">Cartago Ambiental</p>
          <h1>Seguimiento del camión</h1>
        </div>
        <span className={connected ? 'pill online' : 'pill'}>
          {connected ? 'En vivo' : 'Desconectado'}
        </span>
      </header>

      <label className="field">
        Usuario
        <select value={userId} onChange={(event) => setUserId(event.target.value)}>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name} · {user.address}
            </option>
          ))}
        </select>
      </label>

      {error ? <p className="error">{error}</p> : null}

      {status ? (
        <>
          <section className="card">
            <h2>{selectedUser?.name}</h2>
            <p>{status.house.address}</p>
            <p className="muted">
              Casa {status.house.type} · {status.house.status}
            </p>
          </section>

          <section className="grid">
            <article className="card">
              <p className="muted">Camión más cercano</p>
              <h2>{status.nearest_truck?.brand ?? 'Sin datos'}</h2>
              <p>
                {status.nearest_truck?.lat ?? '—'}, {status.nearest_truck?.lng ?? '—'}
              </p>
              <p>Distancia: {formatDistance(status.nearest_truck?.distance_m ?? null)}</p>
              <p>
                Estado:{' '}
                {status.nearest_truck?.nearby ? 'Cerca de tu casa' : 'Fuera de 1.5 km'}
              </p>
            </article>

            <article className={status.notified ? 'card notified' : 'card'}>
              <p className="muted">Notificación</p>
              <h2>{status.notified ? 'Fuiste notificado' : 'Sin notificación'}</h2>
              <p>
                {status.notifications[0]?.message ??
                  'Cuando el camión esté a menos de 1.5 km, el aviso aparece aquí.'}
              </p>
            </article>
          </section>

          <section className="card">
            <h2>Avisos recientes</h2>
            {status.notifications.length === 0 ? (
              <p className="muted">Todavía no hay notificaciones.</p>
            ) : (
              <ul className="list">
                {status.notifications.map((notification) => (
                  <li key={notification.id}>
                    <strong>{notification.message}</strong>
                    <span>{new Date(notification.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
