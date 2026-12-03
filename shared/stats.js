// Words per minute: five characters count as one word.
export const wpm = (correctChars, ms) => (ms > 0 ? (correctChars / 5) / (ms / 60000) : 0);
export const accuracy = (correctKeys, allKeys) => (allKeys > 0 ? correctKeys / allKeys : 1);
// Eight keystrokes inside 120 ms is faster than any human: pasted or scripted.
export function looksPasted(charTimes, run = 8, windowMs = 120) {
  for (let i = run - 1; i < charTimes.length; i++) {
    if (charTimes[i] - charTimes[i - run + 1] < windowMs) return true;
  }
  return false;
}
