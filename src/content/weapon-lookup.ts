import { AegisSheetDatabase, AegisSheetWeapon, AegisShoppingDatabase, AegisShoppingItem } from '../types';
import { getEnglishPerkNameFromHash, getEnglishWeaponNameFromHash } from '../hash-translator';
import { cleanPerkName, cleanWeaponNameBase, isPerkMatch, normName } from './normalize';

let weaponFallbackCache = new WeakMap<AegisSheetDatabase, Map<string, AegisSheetWeapon | null>>();

export function clearWeaponFallbackCache() {
  weaponFallbackCache = new WeakMap();
}

export interface SuperiorsResult {
  byEnergy: AegisSheetWeapon | null;
  byFrame: AegisSheetWeapon | null;
  byBoth: AegisSheetWeapon | null;
}

const superiorsCache = new Map<string, SuperiorsResult>();

export function clearSuperiorsCache() {
  superiorsCache.clear();
}

export interface SheetDbRefs {
  sheetDb?: AegisSheetDatabase | null;
  sheetDbPvE?: AegisSheetDatabase | null;
  sheetDbPvP?: AegisSheetDatabase | null;
}

/**
 * Pure helper function to resolve primary shopping item and alternative fallback.
 */
export function resolveShoppingItem(
  primaryDb: AegisShoppingDatabase | null | undefined,
  fallbackDb: AegisShoppingDatabase | null | undefined,
  normalizedName: string,
  itemHash?: number
): {
  item: AegisShoppingItem | null;
  alt: { primaryName: string; role: string; priority: string; priorityNum: number } | null;
} {
  if (!normalizedName && !itemHash) return { item: null, alt: null };
  const canonicalEnglish = itemHash ? (getEnglishWeaponNameFromHash(itemHash) || getEnglishPerkNameFromHash(itemHash)) : null;
  const canonicalNorm = canonicalEnglish ? normName(canonicalEnglish) : null;

  const namesToTry = [canonicalNorm, normalizedName].filter(Boolean) as string[];
  for (const name of namesToTry) {
    const item = primaryDb?.byName[name] ?? fallbackDb?.byName[name] ?? null;
    const alt = !item
      ? (primaryDb?.alternativesMap[name] ?? fallbackDb?.alternativesMap[name] ?? null)
      : null;
    if (item || alt) return { item, alt };
  }
  return { item: null, alt: null };
}

export function weaponLookupName(name: string, itemHash?: number): string {
  let lookupName = name.split('\n')[0].trim().toLowerCase();
  if (itemHash) {
    const canonicalEnglish = getEnglishWeaponNameFromHash(itemHash);
    if (canonicalEnglish) {
      lookupName = canonicalEnglish.toLowerCase().trim();
    }
  }

  return lookupName;
}

export function findAegisWeapon(
  name: string,
  perksMap?: Record<number, { name: string; icon: string }>,
  activeHashes?: number[],
  elText?: string,
  itemHash?: number,
  targetDb?: AegisSheetDatabase | null
): AegisSheetWeapon | null {
  const db = targetDb;
  if (!db || !db.weapons) return null;

  const lookupName = weaponLookupName(name, itemHash);
  const normalized = lookupName;
  const baseNormalized = cleanWeaponNameBase(normalized);

  // 1. Get variants array for this base weapon name
  const variants = db.variants?.[baseNormalized] || db.variants?.[normalized] || [];

  // 2. Multi-variant disambiguation (when 2+ variants exist for the base name)
  if (variants.length > 1) {
    // Gather ALL perk names & text signals attached to this item (from perksMap, activeHashes, element text)
    const allItemPerkNames: string[] = [];
    if (perksMap) {
      for (const p of Object.values(perksMap)) {
        if (p?.name) {
          const pName = p.name.toLowerCase().trim();
          if (!allItemPerkNames.includes(pName)) {
            allItemPerkNames.push(pName);
          }
        }
      }
    }
    if (activeHashes && perksMap) {
      for (const h of activeHashes) {
        if (perksMap[h]?.name) {
          const hName = perksMap[h].name.toLowerCase().trim();
          if (!allItemPerkNames.includes(hName)) {
            allItemPerkNames.push(hName);
          }
        }
      }
    }
    if (elText) {
      const textWords = elText.toLowerCase().split(/[^a-z0-9]+/);
      for (const w of textWords) {
        if (w && w.length > 2 && !allItemPerkNames.includes(w)) {
          allItemPerkNames.push(w);
        }
      }
    }

    // Check specific Origin Traits & Source Keywords
    const hasIndomitability = allItemPerkNames.some(p => p.includes('indomitability') || p.includes('onslaught') || p.includes('brave'));
    const hasEllipticalOrbit = allItemPerkNames.some(p => p.includes('elliptical orbit') || p.includes('pantheon'));
    const hasGravityWell = allItemPerkNames.some(p => p.includes('gravity well') || p.includes('rotn') || p.includes('rite of the nine'));
    const hasSouldrinker = allItemPerkNames.some(p => p.includes('souldrinker') || p.includes('soul drinker') || p.includes('vow of the disciple'));
    const hasBrayInheritance = allItemPerkNames.some(p => p.includes('bray inheritance') || p.includes('deep stone crypt'));

    // A. Into the Light / BRAVE version (Indomitability / Onslaught / BRAVE)
    if (hasIndomitability) {
      const match = variants.find(v => (v.versionTag === 'brave' || v.name.toLowerCase().includes('brave')));
      if (match) return match;
    }

    // B. Pantheon version (Elliptical Orbit / Pantheon)
    if (hasEllipticalOrbit) {
      const match = variants.find(v => (v.versionTag === 'pantheon' || v.name.toLowerCase().includes('pantheon')));
      if (match) return match;
    }

    // C. Rite of the Nine / RotN version (Gravity Well / RotN / Rite of the Nine)
    if (hasGravityWell) {
      const match = variants.find(v => (v.versionTag === 'rotn' || v.name.toLowerCase().includes('rotn')));
      if (match) return match;
    }

    // D. Raid / Legacy versions (Souldrinker for Vow Forbearance, Bray Inheritance for DSC Succession)
    if (hasSouldrinker || hasBrayInheritance) {
      const match = variants.find(v => !v.versionTag && !v.name.toLowerCase().includes('brave') && !v.name.toLowerCase().includes('pantheon') && !v.name.toLowerCase().includes('rotn'));
      if (match) return match;
    }

    // E. High Albedo (Rocket Sidearm vs Primary Sidearm)
    if (baseNormalized.includes('high albedo')) {
      const isRocketSidearm = allItemPerkNames.some(p => p.includes('rocket') || p.includes('nanotech') || p.includes('origin'));
      if (isRocketSidearm) {
        const match = variants.find(v => v.frame.toLowerCase().includes('rocket') || (v.origin && v.origin !== '-') || v.source?.toLowerCase().includes('triumph'));
        if (match) return match;
      }
    }

    // F. Universal Origin Trait Matcher:
    // If the variant's origin in Aegis's sheet matches any perk on this item
    for (const variant of variants) {
      if (variant.origin && variant.origin !== '-') {
        const cleanOrigin = cleanPerkName(variant.origin);
        if (allItemPerkNames.some(p => isPerkMatch(p, cleanOrigin))) {
          return variant;
        }
      }
    }

    // G. Universal Perk Synergy / Overlap Score Fallback:
    // If origin traits are missing, score each variant against the item's available perks
    if (allItemPerkNames.length > 0) {
      let bestVariant: AegisSheetWeapon | null = null;
      let maxScore = -1;

      for (const variant of variants) {
        let score = 0;
        const vP1s = variant.perk1.split(/[\/\n,]+/).map(cleanPerkName).filter(Boolean);
        const vP2s = variant.perk2.split(/[\/\n,]+/).map(cleanPerkName).filter(Boolean);

        for (const itemPerk of allItemPerkNames) {
          if (vP1s.some(vp => isPerkMatch(itemPerk, vp))) score += 2;
          if (vP2s.some(vp => isPerkMatch(itemPerk, vp))) score += 2;
        }

        if (score > maxScore) {
          maxScore = score;
          bestVariant = variant;
        }
      }

      if (bestVariant && maxScore > 0) {
        return bestVariant;
      }
    }

    // H. Fallback: if no origin traits or perk overlap matched, prefer legacy variant if one exists
    const legacyMatch = variants.find(v => !v.versionTag && !v.name.toLowerCase().includes('brave') && !v.name.toLowerCase().includes('pantheon') && !v.name.toLowerCase().includes('rotn'));
    if (legacyMatch) return legacyMatch;

    return variants[0];
  }

  // 3. Single variant or no variant list fallback
  if (db.weapons[normalized]) return db.weapons[normalized];
  if (db.weapons[baseNormalized]) return db.weapons[baseNormalized];
  if (variants.length > 0 && variants[0]) return variants[0];

  // 4. Fuzzy fallback across all weapons in the sheet
  let fallbacks = weaponFallbackCache.get(db);
  if (!fallbacks) {
    fallbacks = new Map();
    weaponFallbackCache.set(db, fallbacks);
  }
  if (fallbacks.has(normalized)) return fallbacks.get(normalized)!;
  if (fallbacks.size >= 1000) fallbacks.delete(fallbacks.keys().next().value!);
  for (const [sheetKey, weapon] of Object.entries(db.weapons)) {
    const cleanKey = cleanWeaponNameBase(sheetKey);
    if (cleanKey === baseNormalized || sheetKey.toLowerCase().trim() === normalized) {
      fallbacks.set(normalized, weapon);
      return weapon;
    }
  }

  fallbacks.set(normalized, null);
  return null;
}

export function findWeaponCategory(weaponName: string, itemHash?: number, targetDb?: AegisSheetDatabase | null): string {
  const db = targetDb;
  if (!db || !db.categories) return '';
  let lookupName = weaponName.split('\n')[0].trim().toLowerCase();
  if (itemHash) {
    const canonicalEnglish = getEnglishWeaponNameFromHash(itemHash);
    if (canonicalEnglish) {
      lookupName = canonicalEnglish.toLowerCase().trim();
    }
  }
  const norm = lookupName;
  const baseNorm = norm.replace(/\s*\([^)]+\)\s*$/, '').trim();
  for (const [tab, list] of Object.entries(db.categories)) {
    if (list.some(w => {
      const n = w.name.toLowerCase();
      return n === norm || n === baseNorm;
    })) {
      return tab;
    }
  }
  return '';
}

export function findSuperiors(
  categoryTab: string,
  currentEnergy: string,
  currentFrame: string,
  targetDb?: AegisSheetDatabase | null,
  dbRefs?: SheetDbRefs
): SuperiorsResult {
  const db = targetDb;
  if (!db || !db.categories || !categoryTab) {
    return { byEnergy: null, byFrame: null, byBoth: null };
  }

  const normEnergy = currentEnergy.toLowerCase().trim();
  const normFrame = currentFrame.toLowerCase().replace(/ frame$/, '').trim();
  const dbTag = db === dbRefs?.sheetDb ? 'active' : (db === dbRefs?.sheetDbPvP ? 'pvp' : 'pve');
  const cacheKey = `${categoryTab}:${normEnergy}:${normFrame}:${dbTag}`;

  const cached = superiorsCache.get(cacheKey);
  if (cached) return cached;

  const list = db.categories[categoryTab] || [];
  const byEnergy = list.find(w => w.energy.toLowerCase().trim() === normEnergy) || null;
  const byFrame = list.find(w => w.frame.toLowerCase().replace(/ frame$/, '').trim() === normFrame) || null;
  const byBoth = list.find(w =>
    w.energy.toLowerCase().trim() === normEnergy &&
    w.frame.toLowerCase().replace(/ frame$/, '').trim() === normFrame
  ) || null;

  const result: SuperiorsResult = { byEnergy, byFrame, byBoth };
  if (superiorsCache.size > 1000) superiorsCache.clear();
  superiorsCache.set(cacheKey, result);
  return result;
}
