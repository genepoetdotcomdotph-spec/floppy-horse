// The typing rules, shared by the browser and the server so they can never disagree.
// Time is passed in (ms) so the server can replay keys on its own clock.
// A fallen horse holds at most this many red letters; more keys are ignored until Backspace.
export const MAX_WRONG = 20;
import { GETUP_MS } from './protocol.js';

export function createTyping(text, { getUpMs = GETUP_MS } = {}) {
  const ty = {
    text, correct: 0, wrong: '', phase: 'ok', riseUntil: null,
    keystrokes: 0, correctKeystrokes: 0, flops: 0, charTimes: [],
    progress() { return (ty.correct / text.length) * 100; },
    update(t) {
      if (ty.phase === 'rising' && t >= ty.riseUntil) { ty.phase = 'ok'; ty.riseUntil = null; }
    },
    // Returns what the key did: 'correct' | 'wrong' | 'ignored' | 'fixed' | 'finished'
    key(k, t) {
      ty.update(t);
      if (ty.phase === 'done' || ty.phase === 'rising') return 'ignored';
      if (k === 'Backspace') {
        if (!ty.wrong) return 'ignored';
        ty.wrong = ty.wrong.slice(0, -1);
        if (ty.wrong) return 'wrong';
        if (getUpMs > 0) { ty.phase = 'rising'; ty.riseUntil = t + getUpMs; }
        else ty.phase = 'ok';
        return 'fixed';
      }
      if (typeof k !== 'string' || k.length !== 1) return 'ignored';
      if (ty.phase === 'flopped' && ty.wrong.length >= MAX_WRONG) return 'ignored';
      ty.keystrokes++; ty.charTimes.push(t);
      if (ty.phase === 'flopped') { ty.wrong += k; return 'wrong'; }
      if (k !== text[ty.correct]) {
        ty.wrong = k; ty.phase = 'flopped'; ty.flops++;
        return 'wrong';
      }
      ty.correct++; ty.correctKeystrokes++;
      if (ty.correct === text.length) { ty.phase = 'done'; return 'finished'; }
      return 'correct';
    },
  };
  return ty;
}
