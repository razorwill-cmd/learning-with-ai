import { trackEventStream } from './userEvents';
import crypto from 'crypto';
import express from 'express';
import { UserAvatar } from '../types';

export interface RoomPeerState {
  peerId: string;
  userId: string;
  name: string;
  avatar: UserAvatar;
  isAdmin: boolean;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
}

interface ConnectedPeer extends RoomPeerState {
  res: express.Response;
  heartbeat: ReturnType<typeof setInterval>;
}

const ALLOWED_REACTIONS = new Set(['👏', '🔥', '❤️', '👍', '🎉', '😂']);

const MAX_SIGNAL_PAYLOAD_BYTES = 65_536;
const rooms = new Map<string, Map<string, ConnectedPeer>>();
const kickedUsers = new Map<string, Set<string>>();

export const isUserKicked = (roomId: string, userId: string): boolean =>
  Boolean(kickedUsers.get(roomId)?.has(userId));

const publicPeer = (p: ConnectedPeer): RoomPeerState => ({
  peerId: p.peerId,
  userId: p.userId,
  name: p.name,
  avatar: p.avatar,
  isAdmin: p.isAdmin,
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
  user: { id: string; name: string; avatar: UserAvatar; isAdmin?: boolean },
  req: express.Request,
  res: express.Response,
) => {
  if (!trackEventStream(res)) return;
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
  const cleanup = () => {
    clearInterval(heartbeat);
    const cur = rooms.get(roomId);
    if (!cur || !cur.has(peerId)) return;
    cur.delete(peerId);
    if (cur.size === 0) rooms.delete(roomId);
    else broadcast(roomId, 'peer-left', { peerId });
  };

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      cleanup();
    }
  }, 20_000);

  const peer: ConnectedPeer = {
    peerId,
    userId: user.id,
    name: user.name,
    avatar: user.avatar,
    isAdmin: Boolean(user.isAdmin),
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

  req.on('close', cleanup);
  res.on('close', cleanup);
};

export const handleRoomSignal = (
  roomId: string,
  user: { id: string; isAdmin?: boolean },
  body: { fromPeerId?: string; toPeerId?: string; type?: string; payload?: any },
): { ok: boolean; status?: number; message?: string } => {
  const room = rooms.get(roomId);
  if (!room) return { ok: false, status: 404, message: 'Room not active.' };
  const fromPeerId = String(body.fromPeerId || '');
  const sender = room.get(fromPeerId);
  if (!sender || sender.userId !== user.id) {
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

  if (type === 'reaction') {
    const emoji = String(body.payload?.emoji || '');
    if (!ALLOWED_REACTIONS.has(emoji)) return { ok: false, status: 400, message: 'Unsupported reaction.' };
    broadcast(
      roomId,
      'reaction',
      {
        id: `rx-${crypto.randomBytes(4).toString('hex')}`,
        fromPeerId,
        name: sender.name,
        emoji,
        ts: Date.now(),
      },
      fromPeerId,
    );
    return { ok: true };
  }

  if (type === 'mod-mute' || type === 'mod-lower-hand' || type === 'mod-kick') {
    if (!user.isAdmin) return { ok: false, status: 403, message: 'Host privileges required.' };
    const toPeerId = String(body.toPeerId || '');

    if (type === 'mod-mute') {
      const targets =
        toPeerId === 'all'
          ? [...room.values()].filter(p => p.peerId !== fromPeerId && !p.isAdmin)
          : [room.get(toPeerId)].filter((p): p is ConnectedPeer => Boolean(p));
      for (const target of targets) {
        target.muted = true;
        sendEvent(target.res, 'mod-action', { action: 'mute', by: sender.name });
        broadcast(roomId, 'peer-state', publicPeer(target));
      }
      return { ok: true };
    }

    if (type === 'mod-lower-hand') {
      const targets =
        toPeerId === 'all'
          ? [...room.values()].filter(p => p.handRaised)
          : [room.get(toPeerId)].filter((p): p is ConnectedPeer => Boolean(p));
      for (const target of targets) {
        target.handRaised = false;
        sendEvent(target.res, 'mod-action', { action: 'lower-hand', by: sender.name });
        broadcast(roomId, 'peer-state', publicPeer(target));
      }
      return { ok: true };
    }

    if (type === 'mod-kick') {
      const target = room.get(toPeerId);
      if (!target || target.peerId === fromPeerId) return { ok: true };
      let banned = kickedUsers.get(roomId);
      if (!banned) {
        banned = new Set();
        kickedUsers.set(roomId, banned);
      }
      banned.add(target.userId);
      // Disconnect every active tab/peer belonging to the kicked user in this room.
      const toDisconnect = [...room.values()].filter(p => p.userId === target.userId);
      for (const p of toDisconnect) {
        sendEvent(p.res, 'mod-action', { action: 'kick', by: sender.name });
        clearInterval(p.heartbeat);
        room.delete(p.peerId);
        try {
          p.res.end();
        } catch {
          /* already closed */
        }
      }
      if (room.size === 0) {
        rooms.delete(roomId);
      } else {
        for (const p of toDisconnect) broadcast(roomId, 'peer-left', { peerId: p.peerId });
      }
      return { ok: true };
    }
  }

  if (type === 'offer' || type === 'answer' || type === 'ice') {
    const rawPayload = JSON.stringify(body.payload ?? null);
    if (rawPayload.length > MAX_SIGNAL_PAYLOAD_BYTES) {
      return { ok: false, status: 413, message: 'Signal payload too large.' };
    }
    const toPeerId = String(body.toPeerId || '');
    const target = room.get(toPeerId);
    if (!target) return { ok: true }; // peer already left
    sendEvent(target.res, 'signal', { fromPeerId, type, payload: body.payload });
    return { ok: true };
  }

  return { ok: false, status: 400, message: 'Unknown signal type.' };
};

export const getRoomParticipantCount = (roomId: string): number => rooms.get(roomId)?.size || 0;

export const closeRoom = (roomId: string, reason = 'ended') => {
  kickedUsers.delete(roomId);
  const room = rooms.get(roomId);
  if (!room) return;
  for (const peer of room.values()) {
    sendEvent(peer.res, 'meeting-ended', { reason });
    clearInterval(peer.heartbeat);
    try {
      peer.res.end();
    } catch {
      /* already closed */
    }
  }
  rooms.delete(roomId);
};

export const disconnectUserMeetings = (userId: string) => {
  for (const [roomId, room] of rooms.entries()) {
    for (const [peerId, peer] of room.entries()) {
      if (peer.userId !== userId) continue;
      clearInterval(peer.heartbeat);
      room.delete(peerId);
      try { peer.res.end(); } catch { /* ignore */ }
      broadcast(roomId, 'peer-left', { peerId });
    }
    if (room.size === 0) rooms.delete(roomId);
  }
};
