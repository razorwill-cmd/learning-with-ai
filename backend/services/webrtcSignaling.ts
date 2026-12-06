import crypto from 'crypto';
import express from 'express';
import { UserAvatar } from '../types';

export interface RoomPeerState {
  peerId: string;
  userId: string;
  name: string;
  avatar: UserAvatar;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
}

interface ConnectedPeer extends RoomPeerState {
  res: express.Response;
  heartbeat: ReturnType<typeof setInterval>;
}

const rooms = new Map<string, Map<string, ConnectedPeer>>();

const publicPeer = (p: ConnectedPeer): RoomPeerState => ({
  peerId: p.peerId,
  userId: p.userId,
  name: p.name,
  avatar: p.avatar,
  muted: p.muted,
  camOff: p.camOff,
  handRaised: p.handRaised,
  sharing: p.sharing,
});

const sendEvent = (res: express.Response, event: string, data: unknown) => {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* closed */
  }
};

const broadcast = (roomId: string, event: string, data: unknown, exceptPeerId?: string) => {
  const room = rooms.get(roomId);
  if (!room) return;
  for (const [id, peer] of room.entries()) {
    if (id === exceptPeerId) continue;
    sendEvent(peer.res, event, data);
  }
};

export const joinRoomSse = (
  roomId: string,
  user: { id: string; name: string; avatar: UserAvatar },
  req: express.Request,
  res: express.Response,
) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const peerId = `p-${crypto.randomBytes(6).toString('hex')}`;
  let room = rooms.get(roomId);
  if (!room) {
    room = new Map();
    rooms.set(roomId, room);
  }

  const existingPeers = [...room.values()].map(publicPeer);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* ignore */
    }
  }, 20_000);

  const peer: ConnectedPeer = {
    peerId,
    userId: user.id,
    name: user.name,
    avatar: user.avatar,
    muted: false,
    camOff: false,
    handRaised: false,
    sharing: false,
    res,
    heartbeat,
  };

  room.set(peerId, peer);
  sendEvent(res, 'welcome', { peerId, peers: existingPeers });
  broadcast(roomId, 'peer-joined', publicPeer(peer), peerId);

  const cleanup = () => {
    clearInterval(heartbeat);
    const cur = rooms.get(roomId);
    if (!cur || !cur.has(peerId)) return;
    cur.delete(peerId);
    if (cur.size === 0) rooms.delete(roomId);
    else broadcast(roomId, 'peer-left', { peerId });
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
};

export const handleRoomSignal = (
  roomId: string,
  userId: string,
  body: { fromPeerId?: string; toPeerId?: string; type?: string; payload?: any },
): { ok: boolean; status?: number; message?: string } => {
  const room = rooms.get(roomId);
  if (!room) return { ok: false, status: 404, message: 'Room not active.' };
  const fromPeerId = String(body.fromPeerId || '');
  const sender = room.get(fromPeerId);
  if (!sender || sender.userId !== userId) {
    return { ok: false, status: 403, message: 'Invalid peer session.' };
  }

  const type = String(body.type || '');
  if (type === 'state') {
    const p = body.payload || {};
    if (typeof p.muted === 'boolean') sender.muted = p.muted;
    if (typeof p.camOff === 'boolean') sender.camOff = p.camOff;
    if (typeof p.handRaised === 'boolean') sender.handRaised = p.handRaised;
    if (typeof p.sharing === 'boolean') sender.sharing = p.sharing;
    broadcast(roomId, 'peer-state', publicPeer(sender), fromPeerId);
    return { ok: true };
  }

  if (type === 'offer' || type === 'answer' || type === 'ice') {
    const toPeerId = String(body.toPeerId || '');
    const target = room.get(toPeerId);
    if (!target) return { ok: true }; // peer already left
    sendEvent(target.res, 'signal', { fromPeerId, type, payload: body.payload });
    return { ok: true };
  }

  return { ok: false, status: 400, message: 'Unknown signal type.' };
};

export const getRoomParticipantCount = (roomId: string): number => rooms.get(roomId)?.size || 0;
