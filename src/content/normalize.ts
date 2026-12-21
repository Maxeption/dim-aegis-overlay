export const AMMO_TYPE_MAP: Record<string, string> = {
  'Autos': 'Primary',
  'Bows': 'Primary',
  'HCs': 'Primary',
  'Pulses': 'Primary',
  'Scouts': 'Primary',
  'Sidearms': 'Primary',
  'SMGs': 'Primary',
  'BGLs': 'Special',
  'Fusions': 'Special',
  'Glaives': 'Special',
  'Shotguns': 'Special',
  'Snipers': 'Special',
  'Rocket Sidearms': 'Special',
  'Traces': 'Special',
  'HGLs': 'Heavy',
  'LFRs': 'Heavy',
  'LMGs': 'Heavy',
  'Rockets': 'Heavy',
  'Swords': 'Heavy',
  'Other': 'Other'
};

export function normName(s: string): string {
  return (s ?? '').replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Parses a comma, slash, or newline delimited recommendation string into trimmed components.
 * High-performance allocation-free scanner avoids intermediate array copies and regex overhead.
 */
export function parseRecommendations(str: string): string[] {
  if (!str) return [];
  const result: string[] = [];
  let start = 0;
  const len = str.length;
  for (let i = 0; i <= len; i++) {
    const char = i < len ? str[i] : '\n';
    if (char === '/' || char === '\n' || char === ',') {
      if (start < i) {
        // Find trimmed boundaries within [start, i)
        let tStart = start;
        let tEnd = i - 1;
        while (tStart <= tEnd && str.charCodeAt(tStart) <= 32) {
          tStart++;
        }
        while (tEnd >= tStart && str.charCodeAt(tEnd) <= 32) {
          tEnd--;
        }
        if (tStart <= tEnd) {
          result.push(str.substring(tStart, tEnd + 1));
        }
      }
      start = i + 1;
    }
  }
  return result;
}

export function cleanPerkName(name: string): string {
  return (name ?? '')
    .toLowerCase()
    .replace(/\s*\([^)]+\)\s*/g, '') // strip parentheses (e.g. (best), (PvE))
    .replace(/[*+]/g, '')            // strip markers like or +
    .trim();
}

/** Treat DIM's enhanced display names as the same chase target as their base perk. */
export function cleanPerkNameForMatch(name: string): string {
  return cleanPerkName(name).replace(/^enhanced\s+/, '').trim();
}

export function cleanWeaponNameBase(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\s*\([^)]+\)\s*$/gi, '')
    .replace(/\s+(brave|pantheon|rotn|legacy|adept|timelost|harrowed|re-issue|reissued)\s+version$/gi, '')
    .replace(/\s+(brave|pantheon|rotn|legacy|adept|timelost|harrowed|re-issue|reissued)$/gi, '')
    .replace(/^(adept|timelost|harrowed)\s+/gi, '')
    .trim();
}

export function isWordSubsequence(subWords: string[], mainWords: string[]): boolean {
  let subIdx = 0;
  for (let mainIdx = 0; mainIdx < mainWords.length && subIdx < subWords.length; mainIdx++) {
    if (mainWords[mainIdx] === subWords[subIdx]) {
      subIdx++;
    }
  }
  return subIdx === subWords.length;
}

export interface PerkMatchData {
  clean: string;
  words: string[];
  stripped: string;
}

/** Cache map to store pre-parsed representations of perk and recommendation names. */
const perkMatchCache = new Map<string, PerkMatchData>();

/**
 * Returns pre-parsed, memoized string representation of a perk or recommendation name.
 * Caches regex cleanup, word arrays, and stripped strings to avoid costly re-parsing in hot loops.
 */
export function getPerkMatchData(name: string): PerkMatchData {
  const key = name ?? '';
  let cached = perkMatchCache.get(key);
  if (!cached) {
    const clean = key.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const words = clean ? clean.split(' ') : [];
    const stripped = clean.replace(/\s+/g, '');
    cached = { clean, words, stripped };
    perkMatchCache.set(key, cached);
  }
  return cached;
}

/**
 * Checks whether a given perk name matches a recommended perk string.
 * Uses memoized perk data via getPerkMatchData for high-performance matching.
 */
export function isPerkMatch(perkName: string, recName: string): boolean {
  const pData = getPerkMatchData(perkName);
  const rData = getPerkMatchData(recName);

  if (!pData.clean || !rData.clean) return false;

  if (pData.stripped === rData.stripped) return true;

  if (isWordSubsequence(rData.words, pData.words)) return true;
  if (isWordSubsequence(pData.words, rData.words)) return true;

  return false;
}
