import { createLobby, MAX_ROOMS } from '../../server/lobby.js';
import { EMPTY_LOBBY_MS } from '../../shared/protocol.js';

function setup(rnd = Math.random) {
  const clock = { t: 1_000_000 };
  const lobby = createLobby({ now: () => clock.t, rnd, send: () => {} });
  return { clock, lobby };
}

test('the number of rooms is capped: create gives null when full', () => {
  const { lobby } = setup();
  for (let i = 0; i < MAX_ROOMS; i++) expect(lobby.create('easy')).toBeTruthy();
  expect(lobby.create('easy')).toBeNull();
  expect(lobby.rooms.size).toBe(MAX_ROOMS);
});

test('finding a free code gives up instead of looping forever', () => {
  const { lobby } = setup(() => 0);          // always the same code
  expect(lobby.create('easy')).toBe('AAAA');
  expect(lobby.create('easy')).toBeNull();
});

test('a friend room that was made and left without ever racing is gone after a minute', () => {
  const { lobby, clock } = setup();
  const code = lobby.create('easy');
  const room = lobby.get(code);
  room.join('a', 'Alice');
  room.leave('a');
  clock.t += EMPTY_LOBBY_MS + 100;
  lobby.tick(clock.t);
  expect(lobby.get(code)).toBeNull();
});
