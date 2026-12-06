import React, { useEffect, useMemo, useRef, useState } from 'react';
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
      className={`group relative flex items-center justify-center overflow-hidden rounded-2xl border bg-[#161b24] transition-all duration-200 ${
        speaking
          ? 'border-emerald-400/90 ring-2 ring-emerald-400/60 shadow-[0_0_26px_rgba(52,211,153,0.28)]'
          : pinned
            ? 'border-brand-gold/80 ring-1 ring-brand-gold/40 shadow-lg'
            : 'border-white/10 shadow-md'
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
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.06),transparent_65%),linear-gradient(180deg,#1a202c_0%,#11151d_100%)]">
          <div
            className={`rounded-full p-1 transition-all duration-200 ${
              speaking ? 'ring-4 ring-emerald-400/50' : ''
            }`}
          >
            <Avatar avatar={avatar} className={large ? 'h-24 w-24 shadow-xl' : 'h-16 w-16 shadow-lg'} />
          </div>
          <p className="text-xs font-medium text-white/60">
            {camOff ? 'Camera off' : 'Audio only'}
          </p>
        </div>
      )}

      {/* Top-left badges: Presenting / Host / Hand raised */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
        {sharing && (
          <span className="rounded-full bg-brand-gold px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-brand-ink shadow">
            Presenting
          </span>
        )}
        {isHost && (
          <span className="rounded-full border border-brand-gold/40 bg-black/65 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 backdrop-blur-md">
            Host
          </span>
        )}
        {handRaised && (
          <span className="rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 shadow backdrop-blur-md">
            ✋ Hand raised
          </span>
        )}
      </div>

      {/* Top-right hover actions: Pin/Spotlight + Host Moderation */}
      <div className="absolute right-3 top-3 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            title={pinned ? 'Unpin from stage' : 'Pin to spotlight'}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold backdrop-blur-md transition ${
              pinned
                ? 'border-brand-gold bg-brand-gold text-brand-ink'
                : 'border-white/15 bg-black/65 text-white/90 hover:bg-black/85'
            }`}
          >
            {pinned ? '📌 Pinned' : '📌 Pin'}
          </button>
        )}
        {canModerate && !muted && onModMute && (
          <button
            type="button"
            onClick={onModMute}
            title={`Mute ${name}`}
            className="rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-md transition hover:border-amber-400/60 hover:text-amber-200"
          >
            🔇 Mute
          </button>
        )}
        {canModerate && handRaised && onModLowerHand && (
          <button
            type="button"
            onClick={onModLowerHand}
            title={`Lower ${name}'s hand`}
            className="rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-amber-200 backdrop-blur-md transition hover:bg-black/85"
          >
            Lower ✋
          </button>
        )}
        {canModerate && onModKick && (
          <button
            type="button"
            onClick={onModKick}
            title={`Remove ${name} from call`}
            className="rounded-full border border-red-400/40 bg-red-600/80 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md transition hover:bg-red-500"
          >
            Remove
          </button>
        )}
      </div>

      {/* Bottom name, speaking indicator & mic status */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
        <span className="inline-flex max-w-[78%] items-center gap-2 rounded-full border border-white/10 bg-black/65 px-3 py-1 text-xs font-medium text-white backdrop-blur-md">
          {speaking && (
            <span className="inline-flex items-end gap-[2px] h-3" aria-label="Speaking">
              <span className="h-1.5 w-[2.5px] animate-pulse rounded-full bg-emerald-400" />
              <span className="h-3 w-[2.5px] animate-pulse rounded-full bg-emerald-400" />
              <span className="h-2 w-[2.5px] animate-pulse rounded-full bg-emerald-400" />
            </span>
          )}
          <span className="truncate">{name}{isLocal ? ' (You)' : ''}</span>
        </span>
        {muted && (
          <span className="inline-flex items-center rounded-full bg-red-600/90 px-2.5 py-0.5 text-[10px] font-semibold text-white shadow">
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
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const stateRef = useRef({ muted: false, camOff: false, handRaised: false, sharing: false });

  const myName = user.username || user.name || 'Learner';
  const { level: previewMicLevel } = useAudioActivity(phase === 'preview' ? localStream : null, muted);

  const refreshDevices = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(list.filter(d => d.kind === 'audioinput'));
      setVideoDevices(list.filter(d => d.kind === 'videoinput'));
    } catch {
      /* ignore */
    }
  };

  const acquireLocalMedia = async (audioId?: string, videoId?: string) => {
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
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraint, video: false });
        setCamOff(true);
        stateRef.current.camOff = true;
        setMediaNotice('Microphone ready (no camera detected).');
      } catch {
        setMuted(true);
        setCamOff(true);
        stateRef.current.muted = true;
        stateRef.current.camOff = true;
        setMediaNotice('Listen-only mode (allow mic/camera in your browser to speak).');
      }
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
  };

  // Initialize Green Room preview stream on mount; clean up everything on unmount
  useEffect(() => {
    void acquireLocalMedia();
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try { recorderRef.current.stop(); } catch { /* ignore */ }
      }
      recStreamRef.current?.getTracks().forEach(t => t.stop());
      pcsRef.current.forEach(pc => pc.close());
      pcsRef.current.clear();
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      screenStreamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, [meeting.id]);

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
      const pc = pcsRef.current.get(peerId);
      if (pc) {
        pc.close();
        pcsRef.current.delete(peerId);
      }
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
        onLeave();
      }
    });

    es.addEventListener('meeting-ended', () => {
      if (!alive) return;
      notify('The host ended this Live Meet.');
      window.dispatchEvent(new Event('lwa:features-changed'));
      onLeave();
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

    return () => {
      alive = false;
      es.close();
      pcsRef.current.forEach(pc => pc.close());
      pcsRef.current.clear();
      setConnected(false);
    };
  }, [phase, meeting.id]);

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
      const tracks: MediaStreamTrack[] = [...capture.getVideoTracks()];
      const captureAudio = capture.getAudioTracks()[0];
      const micAudio = localStreamRef.current?.getAudioTracks()[0];
      if (captureAudio) tracks.push(captureAudio);
      else if (micAudio) tracks.push(micAudio.clone());

      const combined = new MediaStream(tracks);
      recStreamRef.current = capture;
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
      <section className="flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1015] text-white shadow-xl">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#131720] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              Green Room
            </span>
            <h2 className="truncate text-sm font-semibold text-white">{meeting.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleChat}
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              {showChat ? 'Collapse chat →|' : '|← Show chat'}
            </button>
            <button
              type="button"
              onClick={onLeave}
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
            >
              Back
            </button>
          </div>
        </header>

        <div className="grid flex-1 items-center gap-6 p-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          {/* Camera Preview Card */}
          <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#161b24] shadow-lg">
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
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[radial-gradient(circle_at_50%_35%,rgba(255,255,255,0.06),transparent_65%),linear-gradient(180deg,#1a202c_0%,#11151d_100%)]">
                <Avatar avatar={user.avatar} className="h-24 w-24 shadow-xl" />
                <p className="text-xs font-medium text-white/60">
                  {camOff ? 'Camera is off' : 'No camera detected'}
                </p>
              </div>
            )}

            {/* Preview quick toggles */}
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 backdrop-blur-md">
              <button
                type="button"
                onClick={toggleMic}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  muted ? 'bg-red-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {muted ? '🔇 Muted' : '🎙️ Mic on'}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  camOff ? 'bg-red-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {camOff ? '📷 Cam off' : '📹 Cam on'}
              </button>
              <button
                type="button"
                onClick={() => setSoftBlur(v => !v)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  softBlur ? 'bg-brand-gold text-brand-ink' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                ✨ Blur
              </button>
            </div>
          </div>

          {/* Device Check & Join Panel */}
          <div className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#131720] p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-white/50">Ready to join?</p>
              <h3 className="mt-1 text-lg font-semibold text-white">Check your mic &amp; camera</h3>
              {mediaNotice && <p className="mt-1.5 text-xs text-amber-300/90">{mediaNotice}</p>}
            </div>

            {/* Live Mic Level Meter */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-white/65">
                <span>Microphone level</span>
                <span>{muted ? 'Muted' : previewMicLevel > 0.15 ? 'Sound detected' : 'Speak to test'}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-75"
                  style={{ width: `${muted ? 0 : Math.max(4, Math.round(previewMicLevel * 100))}%` }}
                />
              </div>
            </div>

            {/* Microphone picker */}
            {audioDevices.length > 0 && (
              <label className="block space-y-1 text-xs">
                <span className="text-white/65">Microphone</span>
                <select
                  value={selectedAudioId}
                  onChange={e => {
                    const id = e.target.value;
                    setSelectedAudioId(id);
                    void acquireLocalMedia(id, selectedVideoId || undefined);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0d1015] px-3 py-2 text-xs text-white focus:border-brand-gold focus:outline-none"
                >
                  {audioDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* Camera picker */}
            {videoDevices.length > 0 && (
              <label className="block space-y-1 text-xs">
                <span className="text-white/65">Camera</span>
                <select
                  value={selectedVideoId}
                  onChange={e => {
                    const id = e.target.value;
                    setSelectedVideoId(id);
                    void acquireLocalMedia(selectedAudioId || undefined, id);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#0d1015] px-3 py-2 text-xs text-white focus:border-brand-gold focus:outline-none"
                >
                  {videoDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => setPhase('in-call')}
              className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-gold px-5 py-3 text-sm font-semibold text-brand-ink shadow-md transition hover:brightness-105"
            >
              Join Live Meet
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ==================== PHASE 2: STUDIO THEATER LIVE STAGE ====================
  return (
    <section className="relative flex min-h-[520px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0d1015] text-white shadow-xl">
      {/* Studio Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#131720]/95 px-4 py-3 text-xs backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" aria-hidden="true" />
            Live
          </span>
          <h2 className="truncate text-sm font-semibold text-white">{meeting.title}</h2>
          <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-white/80">
            {formatTimer(elapsedSec)}
          </span>
          <span className="hidden rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-white/75 sm:inline-flex">
            {participantCount} {participantCount === 1 ? 'participant' : 'participants'}
          </span>
          {recording && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-400/40 bg-red-600/25 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-red-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
              REC {formatTimer(recSec)}
            </span>
          )}
          {!connected && <span className="text-[11px] text-white/55">Connecting…</span>}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {user.isAdmin && remoteList.length > 0 && (
            <button
              type="button"
              onClick={() => modMute('all')}
              className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white/85 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              🔇 Mute all
            </button>
          )}
          <button
            type="button"
            onClick={onToggleChat}
            title={showChat ? 'Collapse chat to expand video' : 'Expand chat sidebar'}
            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/90 transition hover:bg-white/15"
          >
            {showChat ? 'Collapse chat →|' : '|← Expand chat'}
          </button>
          {user.isAdmin && onEndMeeting && (
            <button
              type="button"
              onClick={onEndMeeting}
              className="rounded-lg border border-red-400/35 bg-red-600/20 px-3 py-1.5 text-xs font-semibold text-red-200 transition hover:bg-red-600/35"
            >
              End Meet
            </button>
          )}
        </div>
      </header>

      {/* Raised Hands Queue Banner */}
      {raisedHands.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-amber-300">✋ Raised hands ({raisedHands.length}):</span>
            {raisedHands.map(h => (
              <span
                key={h.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-black/35 px-2.5 py-0.5 text-[11px]"
              >
                <span>{h.name}</span>
                {user.isAdmin && !h.isLocal && (
                  <button
                    type="button"
                    onClick={() => modLowerHand(h.id)}
                    className="text-amber-300 hover:underline"
                  >
                    lower
                  </button>
                )}
              </span>
            ))}
          </div>
          {user.isAdmin && (
            <button
              type="button"
              onClick={() => modLowerHand('all')}
              className="text-[11px] font-semibold text-amber-300 hover:underline"
            >
              Lower all
            </button>
          )}
        </div>
      )}

      {/* Main Dark Studio Video Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-3 overflow-y-auto p-4 pb-20">
        {/* Right-edge quick collapse/expand tab for the chat panel */}
        <button
          type="button"
          onClick={onToggleChat}
          title={showChat ? 'Collapse chat sidebar' : 'Show chat sidebar'}
          aria-label={showChat ? 'Collapse chat sidebar' : 'Show chat sidebar'}
          className="hidden lg:flex fixed-none absolute right-0 top-1/2 z-20 -translate-y-1/2 items-center justify-center rounded-l-lg border border-r-0 border-white/15 bg-[#1a202c]/90 px-1.5 py-4 text-xs font-bold text-white/80 shadow-lg backdrop-blur-md transition hover:bg-brand-gold hover:text-brand-ink"
        >
          {showChat ? '›' : '‹'}
        </button>

        {/* Floating Live Reactions Overlay */}
        <div className="pointer-events-none absolute inset-x-0 bottom-20 top-4 z-30 overflow-hidden">
          {reactions.map(rx => (
            <div
              key={rx.id}
              className="lwa-float-reaction absolute bottom-2 flex flex-col items-center"
              style={{ left: `${rx.leftPct}%` }}
            >
              <span className="text-3xl drop-shadow-lg">{rx.emoji}</span>
              <span className="mt-0.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                {rx.name}
              </span>
            </div>
          ))}
        </div>

        {mediaNotice && (
          <div className="mx-auto flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3.5 py-1 text-[11px] text-white/70">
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
          <p className="text-center text-xs text-white/50">
            You&apos;re the first one here — others who click <strong className="text-white/80">Join Call</strong> will appear right beside you automatically.
          </p>
        )}
      </div>

      {/* Floating Frosted-Glass Studio Control Dock */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3">
        {showReactionTray && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/15 bg-[#151923]/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-xl">
            {REACTIONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => sendReaction(emoji)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-xl transition hover:scale-125 hover:bg-white/10"
                title={`Send ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        <footer className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#151923]/90 px-3 py-2 shadow-2xl backdrop-blur-xl">
          <button
            type="button"
            onClick={toggleMic}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              muted
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <span>{muted ? '🔇 Unmute' : '🎙️ Mute'}</span>
          </button>

          <button
            type="button"
            onClick={toggleCam}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              camOff
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <span>{camOff ? '📷 Start video' : '📹 Stop video'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              screenStream
                ? 'bg-brand-gold text-brand-ink shadow-sm'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <span>{screenStream ? '🖥️ Stop sharing' : '🖥️ Share'}</span>
          </button>

          <button
            type="button"
            onClick={toggleHand}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              handRaised
                ? 'bg-amber-400 text-black'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <span>{handRaised ? '✋ Lower' : '✋ Hand'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReactionTray(v => !v)}
            className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              showReactionTray
                ? 'bg-brand-gold text-brand-ink'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title="Send live reaction"
          >
            <span>😊 React</span>
          </button>

          <button
            type="button"
            onClick={() => setSoftBlur(v => !v)}
            className={`hidden items-center gap-1 rounded-full px-3 py-2 text-xs font-semibold transition sm:inline-flex ${
              softBlur
                ? 'bg-brand-gold text-brand-ink'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
            title="Toggle soft camera blur"
          >
            <span>✨ Blur</span>
          </button>

          {user.isAdmin && (
            <button
              type="button"
              onClick={() => void toggleRecording()}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                recording
                  ? 'bg-red-600 text-white animate-pulse'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
              title={recording ? 'Stop recording and download video' : 'Record meeting'}
            >
              <span>{recording ? '⏹ Stop Rec' : '⏺ Record'}</span>
            </button>
          )}

          <span className="mx-1 hidden h-5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-500"
          >
            Leave
          </button>
        </footer>
      </div>
    </section>
  );
};
