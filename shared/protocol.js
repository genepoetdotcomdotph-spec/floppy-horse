// Message names and shared constants between the browser and the game server.
//
// Client -> server:
//   hello {name}            first message; answered with error {reason:'bad-name'} if refused
//   create {difficulty}     make a friend race; answered with room
//   join {code}             join a friend race
//   quick {}                join the quick-race waiting room
//   start {}                host only, in the lobby
//   again {}                host only, after the finish: same group, new text
//   key {k, t}              one key ('a' or 'Backspace'); t = ms since GO on the client's clock
//   pose {parts}            own horse body pose, ~15 per second
//   leave {}
//   ping {}                 heartbeat every 2 s; answered with pong {}
// Server -> client:
//   welcome {id, name}
//   room {code, kind, difficulty, phase, hostId, you, waiting, players:[{id,name,lane,bot,left}]}
//   countdown {goIn}        ms until GO
//   go {text}
//   progress {id, correct, wrongCount, phase, riseIn, flops}
//   pose {id, parts}
//   results {rows:[{id,name,lane,place,wpm,accuracy,flops,dnf,distance,bot,left}]}
//   error {reason}          'no-room' | 'full' | 'racing' | 'bad-name' | 'bad-message' | 'not-host'
export const MSG = {
  HELLO: 'hello', WELCOME: 'welcome', CREATE: 'create', JOIN: 'join', QUICK: 'quick', START: 'start',
  AGAIN: 'again', KEY: 'key', POSE: 'pose', LEAVE: 'leave', ROOM: 'room', COUNTDOWN: 'countdown',
  GO: 'go', PROGRESS: 'progress', RESULTS: 'results', ERROR: 'error', PING: 'ping', PONG: 'pong',
};
export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const MAX_PLAYERS = 6;
export const QUICK_WAIT_MS = 15000;
export const COUNTDOWN_MS = 3000;
export const AFTER_WINNER_MS = 60000;
export const GETUP_MS = 1200;
export const POSE_MS = 66;
export const EMPTY_ROOM_MS = 600000;
export const MAX_WPM = 250;
export const PING_MS = 2000;       // client heartbeat
export const LOST_MS = 5000;       // no answer for this long: connection lost
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
