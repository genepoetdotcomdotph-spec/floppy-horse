// Nickname rules. Free choice, but tidy and not rude.
const ALWAYS = ['fuck', 'shit', 'bitch', 'nazi', 'nigg', 'nigga', 'whore', 'slut', 'faggot', 'retard', 'hitler', 'porn', 'wank', 'bollock', 'motherf', 'kkk', 'rapist', 'pedo', 'paedo', 'cocksuck', 'dickhead', 'asshole', 'arsehole', 'jizz', 'cum ', 'pussy', 'dildo', 'penis', 'vagina', 'anal ', 'boob', 'tits', 'nude', 'xxx'];
const WHOLE = ['cunt', 'dick', 'cock', 'ass', 'arse', 'twat', 'rape', 'sex', 'fag', 'cum', 'anal', 'tit', 'prick', 'piss', 'crap', 'damn', 'hell', 'bastard', 'nig', 'spic', 'chink', 'kike', 'homo', 'tranny', 'isis', 'nsfw', 'fap', 'milf', 'butt', 'poop', 'pee'];
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
const deLeet = (s) => s.toLowerCase().replace(/[013457@$]/g, (c) => LEET[c]);

function isRude(name) {
  const squashed = deLeet(name).replace(/[\s_-]/g, '');
  if (ALWAYS.some((w) => squashed.includes(w.trim()))) return true;
  // split into words on separators, digits and camelCase humps
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[\s_\-0-9]+/).map(deLeet).filter(Boolean);
  return words.some((w) => WHOLE.includes(w) || WHOLE.includes(w.replace(/s$/, '')));
}

export function checkNickname(raw) {
  if (typeof raw !== 'string') return { ok: false, reason: 'Pick a nickname' };
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < 2) return { ok: false, reason: 'At least 2 characters' };
  if (name.length > 16) return { ok: false, reason: 'At most 16 characters' };
  if (!/^[A-Za-z0-9 _-]+$/.test(name)) return { ok: false, reason: 'Letters, numbers, spaces, _ and - only' };
  if (isRude(name)) return { ok: false, reason: 'Please pick a friendlier name' };
  return { ok: true, name };
}
