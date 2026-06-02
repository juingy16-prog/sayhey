import { db } from './firebase-config.js';
import {
  ref, set, push, remove, onChildAdded, onChildRemoved, onDisconnect
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

export class WalkieTalkie {
  constructor({ roomCode, userId, nick, onMembersChange, onTalkingChange }) {
    this.roomCode        = roomCode;
    this.userId          = userId;
    this.nick            = nick;
    this.onMembersChange = onMembersChange;
    this.onTalkingChange = onTalkingChange;

    this.peers           = {};  // peerId → RTCPeerConnection
    this.audioElements   = {};  // peerId → <audio>
    this.pendingCandidates = {}; // peerId → [candidate]
    this.members         = {};  // peerId → { nick }
    this.localStream     = null;
  }

  async init() {
    this.localStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false,
    });
    // Muted by default — PTT unmutes
    this._setMicEnabled(false);

    await this._registerSelf();
    this._listenMembers();
    this._listenSignals();
    this._listenTalking();
  }

  // ── Firebase presence ──────────────────────────────

  async _registerSelf() {
    const memberRef  = ref(db, `rooms/${this.roomCode}/members/${this.userId}`);
    const signalRef  = ref(db, `rooms/${this.roomCode}/signals/${this.userId}`);
    const talkingRef = ref(db, `rooms/${this.roomCode}/talking/${this.userId}`);

    await set(memberRef, { nick: this.nick, joinedAt: Date.now() });

    onDisconnect(memberRef).remove();
    onDisconnect(signalRef).remove();
    onDisconnect(talkingRef).remove();
  }

  _listenMembers() {
    const membersRef = ref(db, `rooms/${this.roomCode}/members`);

    onChildAdded(membersRef, async (snap) => {
      const peerId = snap.key;
      if (peerId === this.userId) {
        this.members[peerId] = snap.val();
        this._notifyMembers();
        return;
      }
      if (this.members[peerId]) return; // already known

      this.members[peerId] = snap.val();
      this._notifyMembers();

      // Smaller ID is always the offerer — prevents simultaneous offer glare
      if (this.userId < peerId) {
        await this._createOffer(peerId);
      }
    });

    onChildRemoved(membersRef, (snap) => {
      const peerId = snap.key;
      if (peerId === this.userId) return;
      this._closePeer(peerId);
      delete this.members[peerId];
      this._notifyMembers();
    });
  }

  _listenSignals() {
    const inboxRef = ref(db, `rooms/${this.roomCode}/signals/${this.userId}`);

    onChildAdded(inboxRef, async (snap) => {
      const signal = snap.val();
      if (!signal) return;

      const { from, type, sdp, candidate } = signal;

      if (type === 'offer')     await this._handleOffer(from, sdp);
      if (type === 'answer')    await this._handleAnswer(from, sdp);
      if (type === 'candidate') await this._handleCandidate(from, candidate);

      remove(snap.ref);
    });
  }

  _listenTalking() {
    const talkingRef = ref(db, `rooms/${this.roomCode}/talking`);

    onChildAdded(talkingRef, (snap) => {
      const peerId = snap.key;
      this.onTalkingChange(peerId, true, this.members[peerId]?.nick);
    });

    onChildRemoved(talkingRef, (snap) => {
      const peerId = snap.key;
      this.onTalkingChange(peerId, false, this.members[peerId]?.nick);
    });
  }

  // ── WebRTC ────────────────────────────────────────

  _createPeerConnection(peerId) {
    if (this.peers[peerId]) return this.peers[peerId];

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.peers[peerId] = pc;

    this.localStream.getTracks().forEach(track => {
      pc.addTrack(track, this.localStream);
    });

    pc.ontrack = (e) => {
      const audio       = document.createElement('audio');
      audio.srcObject   = e.streams[0];
      audio.autoplay    = true;
      audio.playsInline = true;
      document.body.appendChild(audio);
      this.audioElements[peerId] = audio;
      if (typeof applyVolume === 'function') applyVolume();
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this._sendSignal(peerId, {
          type:      'candidate',
          candidate: e.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
        this._closePeer(peerId);
      }
    };

    return pc;
  }

  async _createOffer(peerId) {
    const pc    = this._createPeerConnection(peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this._sendSignal(peerId, { type: 'offer', sdp: offer.sdp });
  }

  async _handleOffer(fromId, sdp) {
    const pc = this._createPeerConnection(fromId);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await this._flushPending(fromId, pc);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this._sendSignal(fromId, { type: 'answer', sdp: answer.sdp });
  }

  async _handleAnswer(fromId, sdp) {
    const pc = this.peers[fromId];
    if (!pc) return;
    await pc.setRemoteDescription({ type: 'answer', sdp });
    await this._flushPending(fromId, pc);
  }

  async _handleCandidate(fromId, candidate) {
    const pc = this.peers[fromId];
    if (pc && pc.remoteDescription) {
      await pc.addIceCandidate(candidate).catch(() => {});
    } else {
      if (!this.pendingCandidates[fromId]) this.pendingCandidates[fromId] = [];
      this.pendingCandidates[fromId].push(candidate);
    }
  }

  async _flushPending(peerId, pc) {
    const queue = this.pendingCandidates[peerId];
    if (!queue) return;
    for (const c of queue) {
      await pc.addIceCandidate(c).catch(() => {});
    }
    delete this.pendingCandidates[peerId];
  }

  _sendSignal(toId, data) {
    const signalRef = ref(db, `rooms/${this.roomCode}/signals/${toId}`);
    push(signalRef, { from: this.userId, ...data });
  }

  _closePeer(peerId) {
    const pc = this.peers[peerId];
    if (pc) { pc.close(); delete this.peers[peerId]; }

    const audio = this.audioElements[peerId];
    if (audio) { audio.srcObject = null; audio.remove(); delete this.audioElements[peerId]; }

    delete this.pendingCandidates[peerId];
  }

  // ── PTT ───────────────────────────────────────────

  startTalking() {
    this._setMicEnabled(true);
    const talkRef = ref(db, `rooms/${this.roomCode}/talking/${this.userId}`);
    set(talkRef, true);
  }

  stopTalking() {
    this._setMicEnabled(false);
    const talkRef = ref(db, `rooms/${this.roomCode}/talking/${this.userId}`);
    remove(talkRef);
  }

  _setMicEnabled(enabled) {
    this.localStream?.getAudioTracks().forEach(t => { t.enabled = enabled; });
  }

  _notifyMembers() {
    this.onMembersChange({ ...this.members });
  }
}
