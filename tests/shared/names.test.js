import { checkNickname } from '../../shared/names.js';

test('trims and accepts good names', () => {
  expect(checkNickname('  Speedy_1 ')).toEqual({ ok: true, name: 'Speedy_1' });
  expect(checkNickname('Hay Hay')).toEqual({ ok: true, name: 'Hay Hay' });
});
test.each(['a', 'x'.repeat(17), 'bad<b>', '', '   ', 'émile'])('rejects %j', (n) => {
  const r = checkNickname(n);
  expect(r.ok).toBe(false);
  expect(typeof r.reason).toBe('string');
});
test('rejects rude words, including simple disguises', () => {
  for (const n of ['fuck', 'FuCk99', 'f_u_c_k', 'sh1t', 'b1tch', 'NaziHorse']) expect(checkNickname(n).ok, n).toBe(false);
});
test('does not block innocent names containing rude letters', () => {
  for (const n of ['Scunthorpe', 'Cassie', 'Grasshopper', 'Dickens']) expect(checkNickname(n).ok, n).toBe(true);
});
test('non-strings are rejected', () => expect(checkNickname(undefined).ok).toBe(false));
