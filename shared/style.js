// How a player's horse looks: kind, colours and accessories. Chosen in the Stable, saved on the
// device, sent with the hello so everyone in a race sees it. Checked on the host side like a nickname.
export const KINDS = ['horse', 'pegasus', 'unicorn', 'alicorn'];           // alicorn = wings + horn
export const COATS = ['#b5651d', '#4a6fa5', '#7a9a3a', '#a34d8f', '#c9a227', '#3f9c9c', '#f2f2f2', '#2b2b2b', '#f4a7c0', '#8b5cf6'];
export const MANES = ['#2b1d14', '#f5e6c8', '#e63946', '#118ab2', '#ffd166', 'rainbow'];
export const SADDLES = ['#e63946', '#f4d35e', '#ff8fab', '#8ecae6', '#ffffff', '#cdb4db', '#111111', '#06d6a0'];
export const HATS = ['none', 'cowboy', 'crown', 'party', 'top', 'cap'];
export const EXTRAS = ['none', 'bow', 'bandana', 'sunglasses', 'flower', 'bell'];

export const DEFAULT_STYLE = Object.freeze({ kind: 'horse', coat: null, mane: '#2b1d14', saddle: null, hat: 'none', extra: 'none' });
// coat / saddle null = the lane colour, like before

export function checkStyle(raw) {
  const s = { ...DEFAULT_STYLE };
  if (!raw || typeof raw !== 'object') return s;
  if (KINDS.includes(raw.kind)) s.kind = raw.kind;
  if (raw.coat === null || COATS.includes(raw.coat)) s.coat = raw.coat ?? null;
  if (MANES.includes(raw.mane)) s.mane = raw.mane;
  if (raw.saddle === null || SADDLES.includes(raw.saddle)) s.saddle = raw.saddle ?? null;
  if (HATS.includes(raw.hat)) s.hat = raw.hat;
  if (EXTRAS.includes(raw.extra)) s.extra = raw.extra;
  return s;
}

export const KIND_LABEL = { horse: 'Horse', pegasus: 'Pegasus', unicorn: 'Unicorn', alicorn: 'Alicorn' };
export const KIND_EMOJI = { horse: '🐴', pegasus: '🪽', unicorn: '🦄', alicorn: '✨' };
export const HAT_LABEL = { none: 'No hat', cowboy: 'Cowboy hat', crown: 'Crown', party: 'Party hat', top: 'Top hat', cap: 'Racing cap' };
export const EXTRA_LABEL = { none: 'Nothing', bow: 'Tail bow', bandana: 'Bandana', sunglasses: 'Sunglasses', flower: 'Flower', bell: 'Neck bell' };
