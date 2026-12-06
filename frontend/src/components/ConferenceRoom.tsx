import React, { useEffect, useRef, useState } from 'react';
import { AppUser, UserAvatar } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { notify } from './Toast';

interface ConferenceRoomProps {
  meeting: db.LiveMeeting;
  user: AppUser;
  showChat: boolean;
  onToggleChat: () => void;
  onLeave: () => void;
  onEndMeeting?: () => void;
}

interface RemotePeer {
  peerId: string;
  userId: string;
  name: string;
  avatar: UserAvatar;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
  stream: MediaStream | null;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const VideoTile: React.FC<{
  stream: MediaStream | null;
  name: string;
  avatar: UserAvatar;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
  isLocal?: boolean;
  large?: boolean;
}> = ({ stream, name, avatar, muted, camOff, handRaised, sharing, isLocal, large }) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) {
      el.play().catch(() => { /* autoplay handled by muted/user gesture */ });
    }
  }, [stream]);

  const hasLiveVideo = Boolean(
    stream &&
      (!camOff || sharing) &&
      stream.getVideoTracks().some(t => t.readyState === 'live' && t.enabled),
  );

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-2xl border border-brand-border/80 bg-brand-surface-light/40 shadow-sm ${
        large ? 'min-h-[320px] flex-1' : 'aspect-video min-h-[180px]'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={Boolean(isLocal)}
        className={`h-full w-full ${sharing ? 'object-contain bg-black' : 'object-cover'} ${
          isLocal && !sharing ? '-scale-x-100' : ''
        } ${hasLiveVideo ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Avatar fallback when camera is off */}
      {!hasLiveVideo && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-gradient-to-b from-brand-surface to-brand-well">
          <Avatar avatar={avatar} className={large ? 'h-24 w-24 shadow-lg' : 'h-16 w-16 shadow-md'} />
          <p className="text-xs font-medium text-brand-text-muted">
            {camOff ? 'Camera off' : 'Audio only'}
          </p>
        </div>
      )}

      {/* Top badges: Hand raised / Screen sharing */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
        {sharing && (
          <span className="rounded-full bg-brand-gold px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-ink shadow">
            Presenting
          </span>
        )}
        {handRaised && (
          <span className="rounded-full border border-brand-gold/50 bg-brand-surface/90 px-2.5 py-0.5 text-[11px] font-semibold text-brand-gold-text shadow backdrop-blur-sm">
            ✋ Hand raised
          </span>
        )}
      </div>

      {/* Bottom name & mic pill */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="inline-flex max-w-[80%] items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-md">
          <span className="truncate">{name}{isLocal ? ' (You)' : ''}</span>
        </span>
        {muted && (
          <span className="inline-flex items-center rounded-full bg-red-600/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow">
            Muted
          </span>
        )}
      </div>
    </div>
  );
};

export const ConferenceRoom: React.FC<ConferenceRoomProps> = ({
  meeting,
  user,
  showChat,
  onToggleChat,
  onLeave,
  onEndMeeting,
}) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Record<string, RemotePeer>>({});
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [connected, setConnected] = useState(false);

  const peerIdRef = useRef<string>('');
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const stateRef = useRef({ muted: false, camOff: false, handRaised: false, sharing: false });

  const myName = user.username || user.name || 'Learner';

  const postSignal = async (type: string, payload: any, toPeerId?: string) => {
    if (!peerIdRef.current) return;
    try {
      await fetch(`/api/chat/meetings/${encodeURIComponent(meeting.id)}/signal`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromPeerId: peerIdRef.current, toPeerId, type, payload }),
      });
    } catch {
      /* ignore transient signal error */
    }
  };

  const syncState = (patch: Partial<typeof stateRef.current>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    void postSignal('state', stateRef.current);
  };

  useEffect(() => {
    let alive = true;
    let es: EventSource | null = null;

    const getActiveVideoTrack = () =>
      screenStreamRef.current?.getVideoTracks()[0] || localStreamRef.current?.getVideoTracks()[0] || null;
    const getActiveAudioTrack = () => localStreamRef.current?.getAudioTracks()[0] || null;

    const createPc = (remotePeerId: string) => {
      const existing = pcsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcsRef.current.set(remotePeerId, pc);

      const audioTrack = getActiveAudioTrack();
      const videoTrack = getActiveVideoTrack();
      const attachStream = localStreamRef.current || new MediaStream();
      if (audioTrack) pc.addTrack(audioTrack, attachStream);
      if (videoTrack) pc.addTrack(videoTrack, screenStreamRef.current || attachStream);

      pc.onicecandidate = e => {
        if (e.candidate) void postSignal('ice', e.candidate.toJSON(), remotePeerId);
      };

      pc.ontrack = e => {
        const stream = e.streams[0] || new MediaStream([e.track]);
        setPeers(prev => {
          const cur = prev[remotePeerId];
          if (!cur) return prev;
          return { ...prev, [remotePeerId]: { ...cur, stream } };
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pcsRef.current.delete(remotePeerId);
        }
      };

      return pc;
    };

    const start = async () => {
      // Request camera + mic gracefully; fall back to audio-only or listen-only if no device
      let stream: MediaStream | null = null;
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            if (alive) {
              setCamOff(true);
              stateRef.current.camOff = true;
              setMediaNotice('Joined with microphone only (no camera available).');
            }
          } catch {
            if (alive) {
              setMuted(true);
              setCamOff(true);
              stateRef.current.muted = true;
              stateRef.current.camOff = true;
              setMediaNotice('Joined in listen-only mode (allow mic/camera in browser to speak).');
            }
          }
        }
      } else if (alive) {
        setMuted(true);
        setCamOff(true);
        stateRef.current.muted = true;
        stateRef.current.camOff = true;
        setMediaNotice('Camera & mic require HTTPS or localhost — joined in listen-only mode.');
      }

      if (!alive) {
        stream?.getTracks().forEach(t => t.stop());
        return;
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      es = new EventSource(`/api/chat/meetings/${encodeURIComponent(meeting.id)}/events`, { withCredentials: true });

      es.addEventListener('welcome', async (ev: MessageEvent) => {
        if (!alive) return;
        const data = JSON.parse(ev.data) as { peerId: string; peers: Omit<RemotePeer, 'stream'>[] };
        peerIdRef.current = data.peerId;
        setConnected(true);
        void postSignal('state', stateRef.current);

        const initial: Record<string, RemotePeer> = {};
        for (const p of data.peers) {
          initial[p.peerId] = { ...p, stream: null };
        }
        setPeers(initial);

        // Newcomer initiates WebRTC offers to all existing peers
        for (const p of data.peers) {
          const pc = createPc(p.peerId);
          try {
            const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
            await pc.setLocalDescription(offer);
            await postSignal('offer', offer, p.peerId);
          } catch { /* ignore */ }
        }
      });

      es.addEventListener('peer-joined', (ev: MessageEvent) => {
        if (!alive) return;
        const p = JSON.parse(ev.data) as Omit<RemotePeer, 'stream'>;
        setPeers(prev => ({ ...prev, [p.peerId]: { ...p, stream: null } }));
      });

      es.addEventListener('peer-state', (ev: MessageEvent) => {
        if (!alive) return;
        const p = JSON.parse(ev.data) as Omit<RemotePeer, 'stream'>;
        setPeers(prev => {
          const cur = prev[p.peerId];
          return { ...prev, [p.peerId]: { ...p, stream: cur?.stream || null } };
        });
      });

      es.addEventListener('peer-left', (ev: MessageEvent) => {
        if (!alive) return;
        const { peerId } = JSON.parse(ev.data) as { peerId: string };
        const pc = pcsRef.current.get(peerId);
        if (pc) {
          pc.close();
          pcsRef.current.delete(peerId);
        }
        setPeers(prev => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      });

      es.addEventListener('signal', async (ev: MessageEvent) => {
        if (!alive) return;
        const { fromPeerId, type, payload } = JSON.parse(ev.data);
        const pc = createPc(fromPeerId);
        try {
          if (type === 'offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await postSignal('answer', answer, fromPeerId);
          } else if (type === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(payload));
          } else if (type === 'ice' && payload) {
            await pc.addIceCandidate(new RTCIceCandidate(payload));
          }
        } catch {
          /* ignore race condition on ICE */
        }
      });
    };

    void start();

    return () => {
      alive = false;
      es?.close();
      pcsRef.current.forEach(pc => pc.close());
      pcsRef.current.clear();
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, [meeting.id]);

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) {
      notify('No microphone detected on this device.', 'error');
      return;
    }
    const nextMuted = !muted;
    track.enabled = !nextMuted;
    setMuted(nextMuted);
    syncState({ muted: nextMuted });
  };

  const toggleCam = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) {
      notify('No camera detected on this device.', 'error');
      return;
    }
    const nextOff = !camOff;
    track.enabled = !nextOff;
    setCamOff(nextOff);
    syncState({ camOff: nextOff });
  };

  const toggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    syncState({ handRaised: next });
  };

  const replaceVideoTrackOnPeers = async (track: MediaStreamTrack | null) => {
    for (const pc of pcsRef.current.values()) {
      const sender = pc.getSenders().find(s => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(track).catch(() => undefined);
      } else if (track) {
        pc.addTrack(track, screenStreamRef.current || localStreamRef.current || new MediaStream([track]));
      }
    }
  };

  const stopScreenShare = async () => {
    screenStreamRef.current?.getTracks().forEach(t => t.stop());
    screenStreamRef.current = null;
    setScreenStream(null);
    const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    await replaceVideoTrackOnPeers(camTrack);
    syncState({ sharing: false });
  };

  const toggleScreenShare = async () => {
    if (screenStreamRef.current) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      notify('Screen sharing is not supported in this browser.', 'error');
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = display.getVideoTracks()[0];
      screenStreamRef.current = display;
      setScreenStream(display);
      await replaceVideoTrackOnPeers(track);
      syncState({ sharing: true });
      track.onended = () => { void stopScreenShare(); };
    } catch {
      /* user cancelled picker */
    }
  };

  const remoteList = Object.values(peers);
  const participantCount = remoteList.length + 1;
  const activeDisplayStream = screenStream || localStream;
  const presentingPeer = remoteList.find(p => p.sharing) || null;
  const someoneSharing = Boolean(screenStream || presentingPeer);

  const gridCols =
    participantCount <= 1
      ? 'grid-cols-1 max-w-3xl mx-auto w-full'
      : participantCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : participantCount <= 4
          ? 'grid-cols-1 sm:grid-cols-2'
          : 'grid-cols-2 lg:grid-cols-3';

  return (
    <section className="card flex min-h-[460px] flex-col overflow-hidden">
      {/* Sleek Native Room Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface px-4 py-3 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-bad/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-bad">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-bad" aria-hidden="true" />
            Live
          </span>
          <h2 className="truncate text-sm font-semibold text-brand-text">{meeting.title}</h2>
          <span className="hidden rounded-full border border-brand-border bg-brand-well px-2.5 py-0.5 text-[11px] font-medium text-brand-text-muted sm:inline-flex">
            {participantCount} {participantCount === 1 ? 'participant' : 'participants'}
          </span>
          {!connected && <span className="text-[11px] text-brand-text-muted">Connecting…</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={onToggleChat} className="btn-quiet px-3 py-1.5 text-xs">
            {showChat ? 'Hide chat' : 'Show chat'}
          </button>
          {user.isAdmin && onEndMeeting && (
            <button type="button" onClick={onEndMeeting} className="btn-quiet px-3 py-1.5 text-xs hover:text-brand-bad">
              End Meet
            </button>
          )}
        </div>
      </header>

      {/* Main Video Stage */}
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto bg-brand-well/60 p-4">
        {mediaNotice && (
          <div className="mx-auto flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3.5 py-1 text-[11px] text-brand-text-muted shadow-sm">
            <span>{mediaNotice}</span>
          </div>
        )}

        {someoneSharing ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Spotlight Presenter Tile */}
            {screenStream ? (
              <VideoTile
                stream={screenStream}
                name={myName}
                avatar={user.avatar}
                muted={muted}
                camOff={false}
                handRaised={handRaised}
                sharing
                isLocal
                large
              />
            ) : presentingPeer ? (
              <VideoTile
                stream={presentingPeer.stream}
                name={presentingPeer.name}
                avatar={presentingPeer.avatar}
                muted={presentingPeer.muted}
                camOff={presentingPeer.camOff}
                handRaised={presentingPeer.handRaised}
                sharing
                large
              />
            ) : null}

            {/* Filmstrip of other participants */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {!screenStream && (
                <VideoTile
                  stream={localStream}
                  name={myName}
                  avatar={user.avatar}
                  muted={muted}
                  camOff={camOff}
                  handRaised={handRaised}
                  sharing={false}
                  isLocal
                />
              )}
              {remoteList
                .filter(p => p.peerId !== presentingPeer?.peerId)
                .map(p => (
                  <VideoTile
                    key={p.peerId}
                    stream={p.stream}
                    name={p.name}
                    avatar={p.avatar}
                    muted={p.muted}
                    camOff={p.camOff}
                    handRaised={p.handRaised}
                    sharing={false}
                  />
                ))}
            </div>
          </div>
        ) : (
          <div className={`grid items-center gap-3 ${gridCols}`}>
            <VideoTile
              stream={activeDisplayStream}
              name={myName}
              avatar={user.avatar}
              muted={muted}
              camOff={camOff}
              handRaised={handRaised}
              sharing={Boolean(screenStream)}
              isLocal
              large={participantCount === 1}
            />
            {remoteList.map(p => (
              <VideoTile
                key={p.peerId}
                stream={p.stream}
                name={p.name}
                avatar={p.avatar}
                muted={p.muted}
                camOff={p.camOff}
                handRaised={p.handRaised}
                sharing={p.sharing}
              />
            ))}
          </div>
        )}

        {participantCount === 1 && (
          <p className="text-center text-xs text-brand-text-muted">
            You&apos;re the first one here — others who click <strong>Join Call</strong> will appear right beside you automatically.
          </p>
        )}
      </div>

      {/* Native Floating-Style Control Dock */}
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-brand-border/80 bg-brand-surface px-4 py-3">
        <button
          type="button"
          onClick={toggleMic}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
            muted
              ? 'border-brand-bad/40 bg-brand-bad/15 text-brand-bad'
              : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
          }`}
        >
          <span>{muted ? '🔇 Unmute' : '🎙️ Mute'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
            camOff
              ? 'border-brand-bad/40 bg-brand-bad/15 text-brand-bad'
              : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
          }`}
        >
          <span>{camOff ? '📷 Start video' : '📹 Stop video'}</span>
        </button>

        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
            screenStream
              ? 'border-brand-gold bg-brand-gold text-brand-ink shadow-sm'
              : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
          }`}
        >
          <span>{screenStream ? '🖥️ Stop sharing' : '🖥️ Share screen'}</span>
        </button>

        <button
          type="button"
          onClick={toggleHand}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition ${
            handRaised
              ? 'border-brand-gold bg-brand-gold/15 text-brand-gold-text'
              : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
          }`}
        >
          <span>{handRaised ? '✋ Lower hand' : '✋ Raise hand'}</span>
        </button>

        <span className="mx-1 hidden h-5 w-px bg-brand-border sm:inline-block" aria-hidden="true" />

        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-500"
        >
          Leave call
        </button>
      </footer>
    </section>
  );
};
