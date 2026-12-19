type SocketLike = {
  readyState: number;
  send: (data: string) => void;
};

const OPEN = 1;
const socketsByUser = new Map<string, Set<SocketLike>>();

export function addUserSocket(userId: string, socket: SocketLike) {
  const sockets = socketsByUser.get(userId) ?? new Set<SocketLike>();
  sockets.add(socket);
  socketsByUser.set(userId, sockets);
}

export function removeUserSocket(userId: string, socket: SocketLike) {
  const sockets = socketsByUser.get(userId);
  if (!sockets) {
    return;
  }

  sockets.delete(socket);
  if (sockets.size === 0) {
    socketsByUser.delete(userId);
  }
}

function send(socket: SocketLike, payload: unknown) {
  if (socket.readyState === OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

export function broadcast(payload: unknown) {
  for (const sockets of socketsByUser.values()) {
    for (const socket of sockets) {
      send(socket, payload);
    }
  }
}

export function sendToUser(userId: string, payload: unknown) {
  const sockets = socketsByUser.get(userId);
  if (!sockets) {
    return;
  }

  for (const socket of sockets) {
    send(socket, payload);
  }
}
