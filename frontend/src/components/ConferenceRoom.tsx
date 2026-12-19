import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/src/components/ui/badge';
import { Dropdown } from './Dropdown';
import { AppUser, UserAvatar } from '../types';
import * as db from '../services/db';
import { Avatar } from './Avatar';
import { notify } from './Toast';
import { Button } from '@/src/components/ui/button';
import { Progress } from '@/src/components/ui/progress';
import { Toggle } from '@/src/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/src/components/ui/tooltip';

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
  isAdmin: boolean;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
  stream: MediaStream | null;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  name: string;
  leftPct: number;
}

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const REACTIONS = ['👏', '🔥', '❤️', '👍', '🎉', '😂'] as const;

const formatTimer = (sec: number): string => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

/** Real-time Web Audio API volume + active-speaker detector for any MediaStream. */
function useAudioActivity(stream: MediaStream | null, muted: boolean): { level: number; speaking: boolean } {
  const [activity, setActivity] = useState({ level: 0, speaking: false });

  useEffect(() => {
    if (!stream || muted) {
      setActivity({ level: 0, speaking: false });
      return;
    }
    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length || audioTracks.every(t => t.readyState !== 'live')) {
      setActivity({ level: 0, speaking: false });
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let rafId = 0;
    let closed = false;
    let lastUpdate = 0;

    try {
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = (now: number) => {
        if (closed) return;
        if (now - lastUpdate >= 90) {
          lastUpdate = now;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) sum += data[i];
          const avg = sum / data.length;
          const level = Math.min(1, avg / 55);
          const speaking = avg > 14;
          setActivity(prev =>
            prev.speaking === speaking && Math.abs(prev.level - level) < 0.04 ? prev : { level, speaking },
          );
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      /* ignore audio context restrictions */
    }

    return () => {
      closed = true;
      cancelAnimationFrame(rafId);
      void ctx?.close().catch(() => undefined);
    };
  }, [stream, muted]);

  return activity;
}

const VideoTile: React.FC<{
  stream: MediaStream | null;
  name: string;
  avatar: UserAvatar;
  muted: boolean;
  camOff: boolean;
  handRaised: boolean;
  sharing: boolean;
  isLocal?: boolean;
  isHost?: boolean;
  large?: boolean;
  pinned?: boolean;
  softBlur?: boolean;
  canModerate?: boolean;
  onTogglePin?: () => void;
  onModMute?: () => void;
  onModLowerHand?: () => void;
  onModKick?: () => void;
}> = ({
  stream,
  name,
  avatar,
  muted,
  camOff,
  handRaised,
  sharing,
  isLocal,
  isHost,
  large,
  pinned,
  softBlur,
  canModerate,
  onTogglePin,
  onModMute,
  onModLowerHand,
  onModKick,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { speaking } = useAudioActivity(stream, muted);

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
      className={`group relative flex items-center justify-center overflow-hidden rounded-2xl border bg-brand-surface transition-all duration-200 ${
        speaking
          ? 'border-brand-good ring-2 ring-brand-good/50 shadow-lg'
          : pinned
            ? 'border-brand-gold ring-2 ring-brand-gold/35 shadow-md'
            : 'border-brand-border shadow-sm'
      } ${large ? 'min-h-[340px] flex-1' : 'aspect-video min-h-[175px]'}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={Boolean(isLocal)}
        className={`h-full w-full transition duration-200 ${sharing ? 'bg-black object-contain' : 'object-cover'} ${
          isLocal && !sharing ? '-scale-x-100' : ''
        } ${softBlur && !sharing ? 'blur-[2.5px] scale-[1.03]' : ''} ${hasLiveVideo ? 'opacity-100' : 'opacity-0'}`}
      />

      {/* Avatar fallback when camera is off */}
      {!hasLiveVideo && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-gradient-to-b from-brand-surface to-brand-well">
          <div
            className={`rounded-full p-1 transition-all duration-200 ${
              speaking ? 'ring-4 ring-brand-good/45' : ''
            }`}
          >
            <Avatar avatar={avatar} className={large ? 'h-24 w-24 shadow-md' : 'h-16 w-16 shadow-sm'} />
          </div>
          <p className="text-xs font-medium text-brand-text-muted">
            {camOff ? 'Camera off' : 'Audio only'}
          </p>
        </div>
      )}

      {/* Top-left badges: Presenting / Host / Hand raised */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
        {sharing && (
          <Badge variant="default" className="px-2.5 text-[10px] font-bold uppercase tracking-wider shadow-sm">
            Presenting
          </Badge>
        )}
        {isHost && (
          <Badge variant="secondary" className="border border-brand-gold/40 bg-brand-surface/95 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-brand-gold-text shadow-sm">
            Host
          </Badge>
        )}
        {handRaised && (
          <Badge variant="secondary" className="border border-brand-gold/50 bg-brand-surface/95 px-2.5 text-[11px] font-semibold text-brand-gold-text shadow-sm">
            ✋ Hand raised
          </Badge>
        )}
      </div>

      {/* Top-right hover actions: Pin/Spotlight + Host Moderation */}
      <div className="absolute right-3 top-3 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
        {onTogglePin && (
          <Tooltip><TooltipTrigger asChild><Toggle variant="chip" pressed={pinned} size="auto"
           
           
            onClick={onTogglePin}
           
            className="rounded-full border px-2.5 py-1 text-[11px] font-semibold shadow-sm border-brand-border bg-brand-surface/95 text-brand-text hover:border-brand-gold/60"
          >
            {pinned ? '📌 Pinned' : '📌 Pin'}
          </Toggle></TooltipTrigger><TooltipContent>{pinned ? 'Unpin from stage' : 'Pin to spotlight'}</TooltipContent></Tooltip>
        )}
        {canModerate && !muted && onModMute && (
          <Tooltip><TooltipTrigger asChild><button
            type="button"
            onClick={onModMute}
           
            className="rounded-full border border-brand-border bg-brand-surface/95 px-2.5 py-1 text-[11px] font-semibold text-brand-text shadow-sm transition-colors hover:border-brand-gold/60"
          >
            🔇 Mute
          </button></TooltipTrigger><TooltipContent>{`Mute ${name}`}</TooltipContent></Tooltip>
        )}
        {canModerate && handRaised && onModLowerHand && (
          <Tooltip><TooltipTrigger asChild><button
            type="button"
            onClick={onModLowerHand}
           
            className="rounded-full border border-brand-gold/40 bg-brand-surface/95 px-2.5 py-1 text-[11px] font-semibold text-brand-gold-text shadow-sm transition-colors hover:bg-brand-gold/15"
          >
            Lower ✋
          </button></TooltipTrigger><TooltipContent>{`Lower ${name}'s hand`}</TooltipContent></Tooltip>
        )}
        {canModerate && onModKick && (
          <Tooltip><TooltipTrigger asChild><button
            type="button"
            onClick={onModKick}
           
            className="rounded-full border border-brand-bad/40 bg-brand-bad px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition-opacity hover:opacity-90"
          >
            Remove
          </button></TooltipTrigger><TooltipContent>{`Remove ${name} from call`}</TooltipContent></Tooltip>
        )}
      </div>

      {/* Bottom name, speaking indicator & mic status */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="inline-flex max-w-[78%] items-center gap-2 rounded-full border border-brand-border/80 bg-brand-surface/95 px-3 py-1 text-xs font-medium text-brand-text shadow-sm">
          {speaking && (
            <span className="inline-flex h-3 items-end gap-[2px]" aria-label="Speaking">
              <span className="h-1.5 w-[2.5px] animate-pulse rounded-full bg-brand-good" />
              <span className="h-3 w-[2.5px] animate-pulse rounded-full bg-brand-good" />
              <span className="h-2 w-[2.5px] animate-pulse rounded-full bg-brand-good" />
            </span>
          )}
          <span className="truncate">{name}{isLocal ? ' (You)' : ''}</span>
        </span>
        {muted && (
          <Badge variant="secondary" className="bg-brand-bad px-2.5 text-[10px] font-semibold text-white shadow-sm">
            Muted
          </Badge>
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
  // Phase: Pre-Join Green Room -> Live Studio Call
  const [phase, setPhase] = useState<'preview' | 'in-call'>('preview');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Record<string, RemotePeer>>({});
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [softBlur, setSoftBlur] = useState(false);
  const [mediaNotice, setMediaNotice] = useState('');
  const [connected, setConnected] = useState(false);

  // Device selection (Green Room)
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');

  // Stage polish: Timer, Pin/Spotlight, Reactions, Recording
  const [elapsedSec, setElapsedSec] = useState(0);
  const [pinnedId, setPinnedId] = useState<string | null>(null); // 'local' or remote peerId
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showReactionTray, setShowReactionTray] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);

  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const peerIdRef = useRef<string>('');
  const iceServersRef = useRef<RTCIceServer[]>(ICE_SERVERS);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const mountedRef = useRef(true);
  const mediaReqSeqRef = useRef(0);
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  const stateRef = useRef({ muted: false, camOff: false, handRaised: false, sharing: false });

  const myName = user.username || user.name || 'Learner';
  const { level: previewMicLevel } = useAudioActivity(phase === 'preview' ? localStream : null, muted);

  const refreshDevices = React.useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      if (!mountedRef.current) return;
      setAudioDevices(list.filter(d => d.kind === 'audioinput'));
      setVideoDevices(list.filter(d => d.kind === 'videoinput'));
    } catch {
      /* ignore */
    }
  }, []);

  const acquireLocalMedia = React.useCallback(async (audioId?: string, videoId?: string) => {
    const seq = ++mediaReqSeqRef.current;
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    let stream: MediaStream | null = null;
    setMediaNotice('');

    if (!navigator.mediaDevices?.getUserMedia) {
      setMuted(true);
      setCamOff(true);
      stateRef.current.muted = true;
      stateRef.current.camOff = true;
      setMediaNotice('Camera & mic require HTTPS or localhost — joining in listen-only mode.');
      localStreamRef.current = null;
      setLocalStream(null);
      return;
    }

    const audioConstraint: MediaTrackConstraints | boolean = audioId ? { deviceId: { exact: audioId } } : true;
    const videoConstraint: MediaTrackConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      ...(videoId ? { deviceId: { exact: videoId } } : {}),
    };

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: videoConstraint });
    } catch {
      if (!mountedRef.current || seq !== mediaReqSeqRef.current) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
        if (!mountedRef.current || seq !== mediaReqSeqRef.current) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }
        setCamOff(true);
        stateRef.current.camOff = true;
        setMediaNotice('Microphone ready (no camera detected).');
      } catch {
        if (!mountedRef.current || seq !== mediaReqSeqRef.current) return;
        setMuted(true);
        setCamOff(true);
        stateRef.current.muted = true;
        stateRef.current.camOff = true;
        setMediaNotice('Listen-only mode (allow mic/camera in your browser to speak).');
      }
    }

    if (!mountedRef.current || seq !== mediaReqSeqRef.current) {
      stream?.getTracks().forEach(t => t.stop());
      return;
    }

    if (stream) {
      stream.getAudioTracks().forEach(t => { t.enabled = !stateRef.current.muted; });
      stream.getVideoTracks().forEach(t => { t.enabled = !stateRef.current.camOff; });
      const activeAudio = stream.getAudioTracks()[0]?.getSettings().deviceId;
      const activeVideo = stream.getVideoTracks()[0]?.getSettings().deviceId;
      if (activeAudio && !audioId) setSelectedAudioId(activeAudio);
      if (activeVideo && !videoId) setSelectedVideoId(activeVideo);
    }

    localStreamRef.current = stream;
    setLocalStream(stream);
    await refreshDevices();
  }, [refreshDevices]);

  // Initialize Green Room preview stream & fetch ICE/TURN config on mount; clean up everything on unmount
  useEffect(() => {
    mountedRef.current = true;
    const pcs = pcsRef.current;
    const pendingIce = pendingIceRef.current;
    void acquireLocalMedia();
    fetch('/api/chat/meetings/ice-config', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (mountedRef.current && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch(() => undefined);
    return () => {
      mountedRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      recStreamRef.current?.getTracks().forEach(t => t.stop());
      pcs.forEach(pc => pc.close());
      pcs.clear();
      pendingIce.clear();
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current = null;
    };
  }, [meeting.id, acquireLocalMedia]);

  // Bind Green Room preview <video>
  useEffect(() => {
    if (phase !== 'preview') return;
    const el = previewVideoRef.current;
    if (!el) return;
    if (el.srcObject !== localStream) el.srcObject = localStream;
    if (localStream) el.play().catch(() => undefined);
  }, [phase, localStream]);

  // Call elapsed timer
  useEffect(() => {
    if (phase !== 'in-call') return;
    setElapsedSec(0);
    const t = setInterval(() => setElapsedSec(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Recording elapsed timer
  useEffect(() => {
    if (!recording) {
      setRecSec(0);
      return;
    }
    const t = setInterval(() => setRecSec(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  const postSignal = React.useCallback(async (type: string, payload: any, toPeerId?: string) => {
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
  }, [meeting.id]);

  const syncState = (patch: Partial<typeof stateRef.current>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    if (phase === 'in-call') void postSignal('state', stateRef.current);
  };

  const spawnReaction = (emoji: string, name: string, id = `rx-${Date.now()}-${Math.random()}`) => {
    const leftPct = 14 + Math.round(Math.random() * 72);
    setReactions(prev => [...prev.slice(-14), { id, emoji, name, leftPct }]);
    setTimeout(() => {
      setReactions(prev => prev.filter(r => r.id !== id));
    }, 2700);
  };

  const sendReaction = (emoji: string) => {
    spawnReaction(emoji, myName);
    void postSignal('reaction', { emoji });
    setShowReactionTray(false);
  };

  // Connect SSE & WebRTC mesh once user clicks "Join Live Meet"
  useEffect(() => {
    if (phase !== 'in-call') return;
    let alive = true;
    const pcs = pcsRef.current;
    const pendingIce = pendingIceRef.current;

    const getActiveVideoTrack = () =>
      screenStreamRef.current?.getVideoTracks()[0] || localStreamRef.current?.getVideoTracks()[0] || null;
    const getActiveAudioTrack = () => localStreamRef.current?.getAudioTracks()[0] || null;

    const createPc = (remotePeerId: string) => {
      const existing = pcs.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      pcs.set(remotePeerId, pc);

      const audioTrack = getActiveAudioTrack();
      const videoTrack = getActiveVideoTrack();
      const attachStream = localStreamRef.current || new MediaStream();
      if (audioTrack) pc.addTrack(audioTrack, attachStream);
      if (videoTrack) pc.addTrack(videoTrack, screenStreamRef.current || attachStream);

      pc.onicecandidate = e => {
        if (e.candidate) void postSignal('ice', e.candidate.toJSON(), remotePeerId);
      };

      pc.ontrack = e => {
        setPeers(prev => {
          const cur = prev[remotePeerId];
          if (!cur) return prev;
          // Preserve existing live tracks of other kinds (e.g. keep remote audio when screen-share video replaces camera).
          const merged = new MediaStream();
          if (cur.stream) {
            for (const t of cur.stream.getTracks()) {
              if (t.readyState === 'live' && t.kind !== e.track.kind) merged.addTrack(t);
            }
          }
          merged.addTrack(e.track);
          if (e.streams[0]) {
            for (const t of e.streams[0].getTracks()) {
              if (t.id !== e.track.id && t.readyState === 'live' && !merged.getTracks().some(x => x.kind === t.kind)) {
                merged.addTrack(t);
              }
            }
          }
          return { ...prev, [remotePeerId]: { ...cur, stream: merged } };
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          pcs.delete(remotePeerId);
          pendingIce.delete(remotePeerId);
        }
      };

      return pc;
    };

    const es = new EventSource(`/api/chat/meetings/${encodeURIComponent(meeting.id)}/events`, { withCredentials: true });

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

      for (const p of data.peers) {
        const pc = createPc(p.peerId);
        try {
          const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
          await pc.setLocalDescription(offer);
          await postSignal('offer', offer, p.peerId);
        } catch {
          /* ignore */
        }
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
      const pc = pcs.get(peerId);
      if (pc) {
        pc.close();
        pcs.delete(peerId);
      }
      pendingIce.delete(peerId);
      setPinnedId(cur => (cur === peerId ? null : cur));
      setPeers(prev => {
        const next = { ...prev };
        delete next[peerId];
        return next;
      });
    });

    es.addEventListener('reaction', (ev: MessageEvent) => {
      if (!alive) return;
      const rx = JSON.parse(ev.data) as { id: string; emoji: string; name: string };
      spawnReaction(rx.emoji, rx.name, rx.id);
    });

    es.addEventListener('mod-action', (ev: MessageEvent) => {
      if (!alive) return;
      const { action, by } = JSON.parse(ev.data) as { action: string; by?: string };
      if (action === 'mute') {
        const track = localStreamRef.current?.getAudioTracks()[0];
        if (track) track.enabled = false;
        setMuted(true);
        stateRef.current.muted = true;
        notify(`${by || 'Host'} muted your microphone.`);
      } else if (action === 'lower-hand') {
        setHandRaised(false);
        stateRef.current.handRaised = false;
      } else if (action === 'kick') {
        notify(`${by || 'Host'} removed you from the meeting.`, 'error');
        onLeaveRef.current();
      }
    });

    es.addEventListener('meeting-ended', () => {
      if (!alive) return;
      notify('The host ended this Live Meet.');
      window.dispatchEvent(new Event('lwa:features-changed'));
      onLeaveRef.current();
    });

    const drainIce = async (remotePeerId: string, pc: RTCPeerConnection) => {
      const queued = pendingIce.get(remotePeerId);
      if (!queued?.length) return;
      pendingIce.delete(remotePeerId);
      for (const c of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
      }
    };

    es.addEventListener('signal', async (ev: MessageEvent) => {
      if (!alive) return;
      const { fromPeerId, type, payload } = JSON.parse(ev.data);
      const pc = createPc(fromPeerId);
      try {
        if (type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          await drainIce(fromPeerId, pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await postSignal('answer', answer, fromPeerId);
        } else if (type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          await drainIce(fromPeerId, pc);
        } else if (type === 'ice' && payload) {
          if (!pc.remoteDescription) {
            const q = pendingIce.get(fromPeerId) || [];
            if (q.length < 64) q.push(payload);
            pendingIce.set(fromPeerId, q);
          } else {
            await pc.addIceCandidate(new RTCIceCandidate(payload));
          }
        }
      } catch {
        /* ignore race condition on ICE */
      }
    });

    return () => {
      alive = false;
      es.close();
      pcs.forEach(pc => pc.close());
      pcs.clear();
      pendingIce.clear();
      setConnected(false);
    };
  }, [phase, meeting.id, postSignal]);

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
      if (!mountedRef.current) {
        display.getTracks().forEach(t => t.stop());
        return;
      }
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

  const toggleRecording = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      return;
    }
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      notify('Local recording is not supported in this browser.', 'error');
      return;
    }
    try {
      const capture = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      if (!mountedRef.current) {
        capture.getTracks().forEach(t => t.stop());
        return;
      }
      const tracks: MediaStreamTrack[] = [...capture.getVideoTracks()];
      const captureAudio = capture.getAudioTracks()[0];
      const micAudio = localStreamRef.current?.getAudioTracks()[0];
      if (captureAudio) tracks.push(captureAudio);
      else if (micAudio) tracks.push(micAudio.clone());

      const combined = new MediaStream(tracks);
      recStreamRef.current = combined;
      recChunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const rec = mimeType ? new MediaRecorder(combined, { mimeType }) : new MediaRecorder(combined);
      recorderRef.current = rec;

      rec.ondataavailable = e => {
        if (e.data && e.data.size > 0) recChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        setRecording(false);
        combined.getTracks().forEach(t => t.stop());
        capture.getTracks().forEach(t => t.stop());
        recStreamRef.current = null;
        recorderRef.current = null;
        if (recChunksRef.current.length > 0) {
          const blob = new Blob(recChunksRef.current, { type: mimeType || 'video/webm' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const slug = meeting.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'live-meet';
          a.href = url;
          a.download = `${slug}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.webm`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          notify('Recording saved to your downloads.');
        }
      };

      capture.getVideoTracks()[0].onended = () => {
        if (rec.state !== 'inactive') rec.stop();
      };

      rec.start(1000);
      setRecording(true);
      notify('Recording started — select Stop Rec anytime to save.');
    } catch {
      /* user cancelled screen picker */
    }
  };

  // Host moderation helpers
  const modMute = (peerId: string, label?: string) => {
    void postSignal('mod-mute', {}, peerId);
    notify(peerId === 'all' ? 'Muted all participants.' : `Muted ${label || 'participant'}.`);
  };
  const modLowerHand = (peerId: string) => {
    void postSignal('mod-lower-hand', {}, peerId);
  };
  const modKick = (peerId: string, label: string) => {
    void postSignal('mod-kick', {}, peerId);
    notify(`Removed ${label} from the call.`);
  };

  const remoteList = Object.values(peers);
  const participantCount = remoteList.length + 1;
  const activeDisplayStream = screenStream || localStream;
  const presentingPeer = remoteList.find(p => p.sharing) || null;

  // Raised hand queue (local + remote)
  const raisedHands = useMemo(() => {
    const list: { id: string; name: string; isLocal: boolean }[] = [];
    if (handRaised) list.push({ id: 'local', name: `${myName} (You)`, isLocal: true });
    for (const p of remoteList) {
      if (p.handRaised) list.push({ id: p.peerId, name: p.name, isLocal: false });
    }
    return list;
  }, [handRaised, myName, remoteList]);

  // Determine Spotlight target: active screen share OR pinned participant
  const spotlightTarget: { kind: 'local' } | { kind: 'remote'; peer: RemotePeer } | null = useMemo(() => {
    if (screenStream) return { kind: 'local' };
    if (presentingPeer) return { kind: 'remote', peer: presentingPeer };
    if (pinnedId === 'local') return { kind: 'local' };
    if (pinnedId) {
      const found = remoteList.find(p => p.peerId === pinnedId);
      if (found) return { kind: 'remote', peer: found };
    }
    return null;
  }, [screenStream, presentingPeer, pinnedId, remoteList]);

  const gridCols =
    participantCount <= 1
      ? 'grid-cols-1 max-w-4xl mx-auto w-full'
      : participantCount <= 4
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-2 lg:grid-cols-3';

  // ==================== PHASE 1: PRE-JOIN GREEN ROOM ====================
  if (phase === 'preview') {
    const hasPreviewVideo = Boolean(
      localStream && !camOff && localStream.getVideoTracks().some(t => t.readyState === 'live' && t.enabled),
    );

    return (
      <section className="card flex min-h-[520px] flex-col overflow-hidden">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Badge variant="secondary" className="gap-1.5 bg-brand-good/15 px-2.5 text-[10px] font-bold uppercase tracking-wider text-brand-good">
              Green Room
            </Badge>
            <h2 className="truncate text-sm font-semibold text-brand-text">{meeting.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" className="px-3 py-1.5 text-xs"
              type="button"
              onClick={onToggleChat}
            >
              {showChat ? 'Collapse chat →|' : '|← Show chat'}
            </Button>
            <Button variant="outline" className="px-3 py-1.5 text-xs"
              type="button"
              onClick={onLeave}
            >
              Back
            </Button>
          </div>
        </header>

        <div className="grid flex-1 items-center gap-6 bg-brand-well/50 p-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {/* Camera Preview Card */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-brand-border bg-brand-surface shadow-sm">
            <video
              ref={previewVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full -scale-x-100 object-cover transition duration-200 ${
                softBlur ? 'blur-[2.5px] scale-[1.03]' : ''
              } ${hasPreviewVideo ? 'opacity-100' : 'opacity-0'}`}
            />
            {!hasPreviewVideo && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-b from-brand-surface to-brand-well">
                <Avatar avatar={user.avatar} className="h-24 w-24 shadow-md" />
                <p className="text-xs font-medium text-brand-text-muted">
                  {camOff ? 'Camera is off' : 'No camera detected'}
                </p>
              </div>
            )}

            {/* Preview quick toggles */}
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-brand-border bg-brand-surface/95 px-2.5 py-1.5 shadow-md backdrop-blur-md">
              <button
                type="button"
                onClick={toggleMic}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                  muted ? 'bg-brand-bad text-white' : 'bg-brand-well text-brand-text hover:bg-brand-surface-light'
                }`}
              >
                {muted ? '🔇 Muted' : '🎙️ Mic on'}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                  camOff ? 'bg-brand-bad text-white' : 'bg-brand-well text-brand-text hover:bg-brand-surface-light'
                }`}
              >
                {camOff ? '📷 Cam off' : '📹 Cam on'}
              </button>
              <Toggle variant="chip" pressed={softBlur} size="auto"
               
               
                onClick={() => setSoftBlur(v => !v)}
                className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold bg-brand-well text-brand-text hover:bg-brand-surface-light"
              >
                ✨ Blur
              </Toggle>
            </div>
          </div>

          {/* Device Check & Join Panel */}
          <div className="card flex flex-col gap-4 p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-text-muted">Ready to join?</p>
              <h3 className="mt-1 text-lg font-semibold text-brand-text">Check your mic &amp; camera</h3>
              {mediaNotice && <p className="mt-1.5 text-xs text-brand-gold-text">{mediaNotice}</p>}
            </div>

            {/* Live Mic Level Meter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-brand-text-muted">
                <span>Microphone level</span>
                <span>{muted ? 'Muted' : previewMicLevel > 0.15 ? 'Sound detected' : 'Speak to test'}</span>
              </div>
              <Progress value={muted ? 0 : Math.max(4, Math.round(previewMicLevel * 100))} className="h-2" indicatorClassName="bg-brand-good" />
            </div>

            {/* Microphone picker */}
            {audioDevices.length > 0 && (
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-brand-text-muted">Microphone</span>
                <Dropdown
                  value={selectedAudioId}
                  onChange={e => {
                    const id = e.target.value;
                    setSelectedAudioId(id);
                    void acquireLocalMedia(id, selectedVideoId || undefined);
                  }}
                  className="field-sm w-full py-2 text-xs"
                >
                  {audioDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </Dropdown>
              </label>
            )}

            {/* Camera picker */}
            {videoDevices.length > 0 && (
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-brand-text-muted">Camera</span>
                <Dropdown
                  value={selectedVideoId}
                  onChange={e => {
                    const id = e.target.value;
                    setSelectedVideoId(id);
                    void acquireLocalMedia(selectedAudioId || undefined, id);
                  }}
                  className="field-sm w-full py-2 text-xs"
                >
                  {videoDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </Dropdown>
              </label>
            )}

            <Button className="mt-1 w-full justify-center py-2.5 text-sm font-semibold"
              type="button"
              onClick={() => setPhase('in-call')}
            >
              Join Live Meet
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // ==================== PHASE 2: THEMED LIVE MEET STAGE ====================
  return (
    <section className="card relative flex min-h-[520px] flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/80 bg-brand-surface px-4 py-3 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <Badge variant="destructive" className="gap-1.5 px-2.5 text-[10px] font-bold uppercase tracking-wider">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-brand-bad" aria-hidden="true" />
            Live
          </Badge>
          <h2 className="truncate text-sm font-semibold text-brand-text">{meeting.title}</h2>
          <Badge variant="outline" className="bg-brand-well px-2.5 font-mono text-[11px] tabular-nums text-brand-text-muted">
            {formatTimer(elapsedSec)}
          </Badge>
          <Badge variant="outline" className="hidden bg-brand-well px-2.5 text-[11px] font-medium text-brand-text-muted sm:inline-flex">
            {participantCount} {participantCount === 1 ? 'participant' : 'participants'}
          </Badge>
          {recording && (
            <Badge variant="destructive" className="gap-1.5 border px-2.5 font-mono text-[11px] font-semibold">
              <span className="h-2 w-2 animate-pulse rounded-full bg-brand-bad" />
              REC {formatTimer(recSec)}
            </Badge>
          )}
          {!connected && <span className="text-[11px] text-brand-text-muted">Connecting…</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {user.isAdmin && remoteList.length > 0 && (
            <Button variant="outline" className="px-2.5 py-1.5 text-xs"
              type="button"
              onClick={() => modMute('all')}
            >
              🔇 Mute all
            </Button>
          )}
          <Tooltip><TooltipTrigger asChild><Button variant="outline" className="px-3 py-1.5 text-xs"
            type="button"
            onClick={onToggleChat}
           
          >
            {showChat ? 'Collapse chat →|' : '|← Expand chat'}
          </Button></TooltipTrigger><TooltipContent>{showChat ? 'Collapse chat to expand video' : 'Expand chat sidebar'}</TooltipContent></Tooltip>
          {user.isAdmin && onEndMeeting && (
            <Button variant="outline" className="px-3 py-1.5 text-xs hover:text-brand-bad"
              type="button"
              onClick={onEndMeeting}
            >
              End Meet
            </Button>
          )}
        </div>
      </header>

      {/* Raised Hands Queue Banner */}
      {raisedHands.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-xs text-brand-text">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-brand-gold-text">✋ Raised hands ({raisedHands.length}):</span>
            {raisedHands.map(h => (
              <Badge variant="outline"
                key={h.id}
                className="gap-1.5 border-brand-gold/35 bg-brand-surface text-[11px]"
              >
                <span>{h.name}</span>
                {user.isAdmin && !h.isLocal && (
                  <button
                    type="button"
                    onClick={() => modLowerHand(h.id)}
                    className="font-semibold text-brand-gold-text hover:underline"
                  >
                    lower
                  </button>
                )}
              </Badge>
            ))}
          </div>
          {user.isAdmin && (
            <button
              type="button"
              onClick={() => modLowerHand('all')}
              className="text-[11px] font-semibold text-brand-gold-text hover:underline"
            >
              Lower all
            </button>
          )}
        </div>
      )}

      {/* Main Themed Video Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto bg-brand-well/60 p-4 pb-20">
        {/* Right-edge quick collapse/expand tab for the chat panel */}
        <Tooltip><TooltipTrigger asChild><button
          type="button"
          onClick={onToggleChat}
         
          aria-label={showChat ? 'Collapse chat sidebar' : 'Show chat sidebar'}
          className="absolute right-0 top-1/2 z-20 hidden -translate-y-1/2 items-center justify-center rounded-l-lg border border-r-0 border-brand-border bg-brand-surface/95 px-1.5 py-4 text-xs font-bold text-brand-text-muted shadow-md backdrop-blur-md transition hover:bg-brand-gold hover:text-brand-ink lg:flex"
        >
          {showChat ? '›' : '‹'}
        </button></TooltipTrigger><TooltipContent>{showChat ? 'Collapse chat sidebar' : 'Show chat sidebar'}</TooltipContent></Tooltip>

        {/* Floating Live Reactions Overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-20 top-4 z-30 overflow-hidden">
          {reactions.map(rx => (
            <div
              key={rx.id}
              className="lwa-float-reaction absolute bottom-2 flex flex-col items-center"
              style={{ left: `${rx.leftPct}%` }}
            >
              <span className="text-3xl drop-shadow-md">{rx.emoji}</span>
              <Badge variant="outline" className="mt-0.5 text-[10px] font-medium text-brand-text shadow-sm backdrop-blur-sm">
                {rx.name}
              </Badge>
            </div>
          ))}
        </div>

        {mediaNotice && (
          <div className="mx-auto flex items-center gap-2 rounded-full border border-brand-border bg-brand-surface px-3.5 py-1 text-[11px] text-brand-text-muted shadow-sm">
            <span>{mediaNotice}</span>
          </div>
        )}

        {spotlightTarget ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Spotlight Tile */}
            {spotlightTarget.kind === 'local' ? (
              <VideoTile
                stream={activeDisplayStream}
                name={myName}
                avatar={user.avatar}
                muted={muted}
                camOff={screenStream ? false : camOff}
                handRaised={handRaised}
                sharing={Boolean(screenStream)}
                isLocal
                isHost={Boolean(user.isAdmin)}
                softBlur={softBlur}
                large
                pinned={pinnedId === 'local'}
                onTogglePin={screenStream ? undefined : () => setPinnedId(cur => (cur === 'local' ? null : 'local'))}
              />
            ) : (
              <VideoTile
                stream={spotlightTarget.peer.stream}
                name={spotlightTarget.peer.name}
                avatar={spotlightTarget.peer.avatar}
                muted={spotlightTarget.peer.muted}
                camOff={spotlightTarget.peer.camOff}
                handRaised={spotlightTarget.peer.handRaised}
                sharing={spotlightTarget.peer.sharing}
                isHost={spotlightTarget.peer.isAdmin}
                large
                pinned={pinnedId === spotlightTarget.peer.peerId}
                canModerate={Boolean(user.isAdmin)}
                onTogglePin={() =>
                  setPinnedId(cur => (cur === spotlightTarget.peer.peerId ? null : spotlightTarget.peer.peerId))
                }
                onModMute={() => modMute(spotlightTarget.peer.peerId, spotlightTarget.peer.name)}
                onModLowerHand={() => modLowerHand(spotlightTarget.peer.peerId)}
                onModKick={() => modKick(spotlightTarget.peer.peerId, spotlightTarget.peer.name)}
              />
            )}

            {/* Compact Filmstrip of other participants */}
            {(participantCount > 1 || screenStream) && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {spotlightTarget.kind !== 'local' && (
                  <VideoTile
                    stream={localStream}
                    name={myName}
                    avatar={user.avatar}
                    muted={muted}
                    camOff={camOff}
                    handRaised={handRaised}
                    sharing={false}
                    isLocal
                    isHost={Boolean(user.isAdmin)}
                    softBlur={softBlur}
                    onTogglePin={() => setPinnedId('local')}
                  />
                )}
                {remoteList
                  .filter(p => !(spotlightTarget.kind === 'remote' && spotlightTarget.peer.peerId === p.peerId))
                  .map(p => (
                    <VideoTile
                      key={p.peerId}
                      stream={p.stream}
                      name={p.name}
                      avatar={p.avatar}
                      muted={p.muted}
                      camOff={p.camOff}
                      handRaised={p.handRaised}
                      sharing={p.sharing}
                      isHost={p.isAdmin}
                      canModerate={Boolean(user.isAdmin)}
                      onTogglePin={() => setPinnedId(p.peerId)}
                      onModMute={() => modMute(p.peerId, p.name)}
                      onModLowerHand={() => modLowerHand(p.peerId)}
                      onModKick={() => modKick(p.peerId, p.name)}
                    />
                  ))}
              </div>
            )}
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
              isHost={Boolean(user.isAdmin)}
              softBlur={softBlur}
              large={participantCount === 1}
              pinned={pinnedId === 'local'}
              onTogglePin={participantCount > 1 ? () => setPinnedId('local') : undefined}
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
                isHost={p.isAdmin}
                canModerate={Boolean(user.isAdmin)}
                onTogglePin={() => setPinnedId(p.peerId)}
                onModMute={() => modMute(p.peerId, p.name)}
                onModLowerHand={() => modLowerHand(p.peerId)}
                onModKick={() => modKick(p.peerId, p.name)}
              />
            ))}
          </div>
        )}

        {participantCount === 1 && (
          <p className="text-center text-xs text-brand-text-muted">
            You&apos;re the first one here — others who click <strong className="text-brand-text">Join Call</strong> will appear right beside you automatically.
          </p>
        )}
      </div>

      {/* Floating Frosted-Glass Control Dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3">
        {showReactionTray && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-brand-border bg-brand-surface/95 px-2.5 py-1.5 shadow-lg">
            {REACTIONS.map(emoji => (
              <Tooltip key={emoji}><TooltipTrigger asChild><button
               
                type="button"
                onClick={() => sendReaction(emoji)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-125 hover:bg-brand-well"
               
              >
                {emoji}
              </button></TooltipTrigger><TooltipContent>{`Send ${emoji}`}</TooltipContent></Tooltip>
            ))}
          </div>
        )}

        <footer className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-brand-border bg-brand-surface/95 px-3 py-2 shadow-lg">
          <button
            type="button"
            onClick={toggleMic}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
              muted
                ? 'border-brand-bad/40 bg-brand-bad/15 text-brand-bad hover:bg-brand-bad/25'
                : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
            }`}
          >
            <span>{muted ? '🔇 Unmute' : '🎙️ Mute'}</span>
          </button>

          <button
            type="button"
            onClick={toggleCam}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
              camOff
                ? 'border-brand-bad/40 bg-brand-bad/15 text-brand-bad hover:bg-brand-bad/25'
                : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
            }`}
          >
            <span>{camOff ? '📷 Start video' : '📹 Stop video'}</span>
          </button>

          <Toggle
            variant="chip"
            size="auto"
            pressed={Boolean(screenStream)}
            onClick={() => void toggleScreenShare()}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold bg-brand-well text-brand-text hover:border-brand-gold/60"
          >
            <span>{screenStream ? '🖥️ Stop sharing' : '🖥️ Share'}</span>
          </Toggle>

          <Toggle variant="chip" pressed={handRaised} size="auto"
           
           
            onClick={toggleHand}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60"
          >
            <span>{handRaised ? '✋ Lower' : '✋ Hand'}</span>
          </Toggle>

          <Tooltip><TooltipTrigger asChild><Toggle variant="chip" pressed={showReactionTray} size="auto"
           
           
            onClick={() => setShowReactionTray(v => !v)}
            className="inline-flex items-center gap-1 rounded-full border px-3.5 py-2 text-xs font-semibold border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60"
           
          >
            <span>😊 React</span>
          </Toggle></TooltipTrigger><TooltipContent>Send live reaction</TooltipContent></Tooltip>

          <Tooltip><TooltipTrigger asChild><Toggle variant="chip" pressed={softBlur} size="auto"
           
           
            onClick={() => setSoftBlur(v => !v)}
            className="hidden items-center gap-1 rounded-full border px-3 py-2 text-xs font-semibold sm:inline-flex border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60"
           
          >
            <span>✨ Blur</span>
          </Toggle></TooltipTrigger><TooltipContent>Toggle soft camera blur</TooltipContent></Tooltip>

          {user.isAdmin && (
            <Tooltip><TooltipTrigger asChild><button
              type="button"
              onClick={() => void toggleRecording()}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition ${
                recording
                  ? 'animate-pulse border-brand-bad bg-brand-bad text-white'
                  : 'border-brand-border bg-brand-well text-brand-text hover:border-brand-gold/60'
              }`}
             
            >
              <span>{recording ? '⏹ Stop Rec' : '⏺ Record'}</span>
            </button></TooltipTrigger><TooltipContent>{recording ? 'Stop recording and download video' : 'Record meeting'}</TooltipContent></Tooltip>
          )}

          <span className="mx-1 hidden h-5 w-px bg-brand-border sm:inline-block" aria-hidden="true" />

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-bad px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            Leave
          </button>
        </footer>
      </div>
    </section>
  );
};
