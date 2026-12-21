import { computeGrade, evaluateCustomRoll, gradeValue as getGradeValue, GradeSettings, Slots } from '../grading';
import { scoreWeapon } from '../scorer';
import { getRecommendedMasterworks } from '../tooltip';
import { masterworkMatches } from '../masterwork';
import { t } from '../i18n';
import { getEnglishPerkNameFromHash, getEnglishWeaponNameFromHash, getLocalizedPerkName, getLocalizedStatName, getPerkHashFromEnglish, getPerkIcon } from '../hash-translator';
import {
  AegisSheetDatabase,
  AegisSheetWeapon,
  AegisShoppingDatabase,
  DualSheetInfo,
  ScoringResult,
  SheetPerksGroup,
  TooltipPerk,
  WishlistDatabase,
} from '../types';
import { cleanPerkName, isPerkMatch, normName } from './normalize';
import { formatRollDisplayGrade } from './grade-format';
import { findAegisWeapon, findSuperiors, findWeaponCategory, resolveShoppingItem } from './weapon-lookup';

export interface EvaluatedPerk {
  name: string;
  hash?: number;
  icon?: string;
  matched: boolean;
  status: 'active' | 'selectable' | 'missing';
}

export type AvailablePerk = { hash: number; name: string; icon: string; active: boolean };

export interface SheetScoringContext {
  aegisMode: 'pve' | 'pvp' | 'both';
  scoringSource: string;
  gradeSettings: GradeSettings;
  enhancedToNormalMap: Record<number, number>;
  perkNameToIcon: Record<string, string>;
  customGradeCache: Map<string, ReturnType<typeof evaluateCustomRoll>>;
}

export interface WeaponEvaluationContext extends SheetScoringContext {
  aegisDbMode: string;
  aegisTwoTier: boolean;
  aegisGradeDisplayMode: 'equipped' | 'dual' | 'potential';
  wishlistDb: WishlistDatabase;
  lightggDb: Record<string, string>;
  aegisSheetDb: AegisSheetDatabase | null;
  aegisSheetDbPvE: AegisSheetDatabase | null;
  aegisSheetDbPvP: AegisSheetDatabase | null;
  aegisShoppingDb: AegisShoppingDatabase | null;
  aegisShoppingDbPvE: AegisShoppingDatabase | null;
  aegisShoppingDbPvP: AegisShoppingDatabase | null;
}

export function prepareAvailablePerks(
  perksMap: Record<number, { name: string; icon: string }>,
  activeHashes: number[]
): AvailablePerk[] {
  return Object.entries(perksMap).flatMap(([hashStr, p]) => {
    const hash = parseInt(hashStr, 10);
    return isNaN(hash) ? [] : [{ hash, name: p.name.toLowerCase().trim(), icon: p.icon, active: activeHashes.includes(hash) }];
  });
}

// Cache only string preparation; manifest lookups and localized details stay current.
const recommendationCache = new Map<string, { rawRec: string; rec: string }[]>();

export function prepareRecommendations(recString: string) {
  let recs = recommendationCache.get(recString);
  if (!recs) {
    recs = recString.split(/[\/\n]+/).map(raw => {
      const rawRec = raw.trim();
      return { rawRec, rec: cleanPerkName(rawRec) };
    }).filter(({ rawRec, rec }) => rawRec && rec);
    if (recommendationCache.size >= 1500) recommendationCache.delete(recommendationCache.keys().next().value!);
    recommendationCache.set(recString, recs);
  }
  return recs;
}

export function evaluateCategoryPerks(
  recString: string,
  availablePerks: { hash: number; name: string; icon: string; active: boolean }[],
  perksMap: Record<number, { name: string; icon: string }>,
  enhancedToNormalMap: Record<number, number>,
  perkNameToIcon: Record<string, string>
): EvaluatedPerk[] {
  if (!recString || recString.trim() === '' || recString.trim() === '-' || recString.toLowerCase() === 'none') {
    return [];
  }

  const results: EvaluatedPerk[] = [];

  for (const { rawRec, rec } of prepareRecommendations(recString)) {
    const recHash = getPerkHashFromEnglish(rawRec);
    let foundPerk: { hash: number; name: string; icon: string; active: boolean } | null = null;

    const matchesRec = (p: { hash: number; name: string }) => {
      // 1. Direct name match (e.g. English DIM)
      if (isPerkMatch(p.name, rec)) return true;

      // 2. English name from Hash match (e.g. non-English DIM)
      const englishName = getEnglishPerkNameFromHash(p.hash);
      if (englishName && isPerkMatch(englishName, rec)) return true;

      // 3. Normal hash from enhancedToNormalMap
      const normalHash = enhancedToNormalMap[p.hash];
      if (normalHash) {
        const normalEnglish = getEnglishPerkNameFromHash(normalHash);
        if (normalEnglish && isPerkMatch(normalEnglish, rec)) return true;
        if (recHash && normalHash === recHash) return true;
      }

      // 4. Hash exact match
      if (recHash && p.hash === recHash) return true;

      return false;
    };

    // First pass: try to find an active matching perk
    for (const perk of availablePerks) {
      if (perk.active && matchesRec(perk)) {
        foundPerk = perk;
        break;
      }
    }

    // Second pass: if no active match, try to find a selectable matching perk
    if (!foundPerk) {
      for (const perk of availablePerks) {
        if (matchesRec(perk)) {
          foundPerk = perk;
          break;
        }
      }
    }

    if (foundPerk) {
      results.push({
        name: perksMap[foundPerk.hash]?.name || foundPerk.name,
        hash: foundPerk.hash,
        icon: foundPerk.icon,
        matched: true,
        status: foundPerk.active ? 'active' : 'selectable',
      });
    } else {
      // Localized display name and icon for missing perks
      const displayName = getLocalizedPerkName(rawRec);
      const missingIcon = getPerkIcon(rawRec) || perkNameToIcon[rec] || perkNameToIcon[displayName.toLowerCase().trim()];
      results.push({
        name: displayName,
        hash: recHash || undefined,
        icon: missingIcon || undefined,
        matched: false,
        status: 'missing',
      });
    }
  }

  return results;
}

export function getSlotStatusFromEvaluations(evals: EvaluatedPerk[]): 'active' | 'selectable' | 'missing' {
  if (evals.length === 0) {
    return 'active'; // treated as active if no recommendations exist
  }
  if (evals.some(e => e.status === 'active')) {
    return 'active';
  }
  if (evals.some(e => e.status === 'selectable')) {
    return 'selectable';
  }
  return 'missing';
}

export function scoreSheetWeapon(
  sheetWeapon: AegisSheetWeapon,
  perksMap: Record<number, { name: string; icon: string }>,
  activeHashes: number[],
  ctx: SheetScoringContext,
  context: 'pve' | 'pvp' = ctx.aegisMode === 'pvp' ? 'pvp' : 'pve',
  equippedMasterwork = '',
  availablePerks?: AvailablePerk[],
): {
  result: ScoringResult;
  potentialGrade: string;
  upgradeAdvice: string;
  sheetPerks: SheetPerksGroup;
} {
  if (sheetWeapon.exoticViability || sheetWeapon.source === 'Exotic') {
    const grade = sheetWeapon.tier ? sheetWeapon.tier.trim() : 'S';
    return {
      result: {
        grade,
        matchPercentage: 100,
        matchedPerks: activeHashes,
        missingPerks: [],
        notes: sheetWeapon.notes,
        wishlistPerks: [],
      },
      potentialGrade: grade,
      upgradeAdvice: '',
      sheetPerks: { matched: [], missing: [], all: [] }
    };
  }

  availablePerks ??= prepareAvailablePerks(perksMap, activeHashes);

  const barrelEvals = evaluateCategoryPerks(sheetWeapon.barrel, availablePerks, perksMap, ctx.enhancedToNormalMap, ctx.perkNameToIcon);
  const magEvals = evaluateCategoryPerks(sheetWeapon.mag, availablePerks, perksMap, ctx.enhancedToNormalMap, ctx.perkNameToIcon);
  const p1Evals = evaluateCategoryPerks(sheetWeapon.perk1, availablePerks, perksMap, ctx.enhancedToNormalMap, ctx.perkNameToIcon);
  const p2Evals = evaluateCategoryPerks(sheetWeapon.perk2, availablePerks, perksMap, ctx.enhancedToNormalMap, ctx.perkNameToIcon);
  const originEvals = evaluateCategoryPerks(sheetWeapon.origin, availablePerks, perksMap, ctx.enhancedToNormalMap, ctx.perkNameToIcon);

  const barrelStatus = getSlotStatusFromEvaluations(barrelEvals);
  const magStatus = getSlotStatusFromEvaluations(magEvals);
  const p1Status = getSlotStatusFromEvaluations(p1Evals);
  const p2Status = getSlotStatusFromEvaluations(p2Evals);
  const originStatus = getSlotStatusFromEvaluations(originEvals);

  const statuses: Slots = [p1Status, p2Status, magStatus, barrelStatus, originStatus];
  let custom: ReturnType<typeof evaluateCustomRoll> | null = null;
  if (ctx.gradeSettings.rulesEnabled && ctx.scoringSource !== 'lightgg') {
    const rules = context === 'pvp' && ctx.gradeSettings.separatePvp ? ctx.gradeSettings.pvp : ctx.gradeSettings.pve;
    const masterworkMatched = !Object.values(rules).some(rule => rule.enabled && rule.masterwork) || masterworkMatches(getRecommendedMasterworks(sheetWeapon), equippedMasterwork, getLocalizedStatName);
    const key = `${context}:${statuses.join(',')}:${masterworkMatched}`;
    custom = ctx.customGradeCache.get(key) || evaluateCustomRoll(statuses, rules, masterworkMatched);
    ctx.customGradeCache.set(key, custom);
  }
  const currentGrade = custom?.grade ?? computeGrade(...statuses, false);
  const potentialGrade = custom?.potentialGrade ?? computeGrade(...statuses, true);

  let pct = 0;
  const slots = [barrelStatus, magStatus, p1Status, p2Status];
  for (const s of slots) {
    if (s === 'active') pct += 25;
    else if (s === 'selectable') pct += 15;
  }

  const matchedList: TooltipPerk[] = [];
  const missingList: TooltipPerk[] = [];
  const allList: TooltipPerk[] = [];

  const categories: { type: TooltipPerk['type']; evals: EvaluatedPerk[] }[] = [
    { type: 'barrel', evals: barrelEvals },
    { type: 'mag', evals: magEvals },
    { type: 'perk1', evals: p1Evals },
    { type: 'perk2', evals: p2Evals },
    { type: 'origin', evals: originEvals },
  ];

  const selectablePerkNames: string[] = [];

  for (const cat of categories) {
    for (let i = 0; i < cat.evals.length; i++) {
      const perk = cat.evals[i];
      const tooltipPerk: TooltipPerk = {
        name: perk.name,
        hash: perk.hash,
        icon: perk.icon,
        matched: perk.matched,
        type: cat.type,
        status: perk.status,
        rankIndex: i + 1,
      };

      allList.push(tooltipPerk);

      if (perk.status === 'active' || perk.status === 'selectable') {
        matchedList.push(tooltipPerk);
        if (perk.status === 'selectable') {
          const formattedName = perk.name.replace(/\b\w/g, c => c.toUpperCase());
          if (!selectablePerkNames.includes(formattedName)) {
            selectablePerkNames.push(formattedName);
          }
        }
      } else {
        missingList.push(tooltipPerk);
      }
    }
  }

  const isSlotMatched = (s: 'active' | 'selectable' | 'missing') => s === 'active' || s === 'selectable';
  const hasBarrel = isSlotMatched(barrelStatus) || !sheetWeapon.barrel || sheetWeapon.barrel === '-';
  const hasMag = isSlotMatched(magStatus) || !sheetWeapon.mag || sheetWeapon.mag === '-';
  const hasP1 = isSlotMatched(p1Status);
  const hasP2 = isSlotMatched(p2Status);
  const hasOrigin = isSlotMatched(originStatus) || !sheetWeapon.origin || sheetWeapon.origin === '-';

  const matchedSlots = (hasBarrel ? 1 : 0) + (hasMag ? 1 : 0) + (hasP1 ? 1 : 0) + (hasP2 ? 1 : 0) + (hasOrigin ? 1 : 0);
  const isPerfect5of5 = hasBarrel && hasMag && hasP1 && hasP2 && hasOrigin;
  const isOmniRoll = missingList.length === 0 && matchedList.length >= 4;

  let upgradeAdvice = '';
  const curIdx = getGradeValue(currentGrade);
  const potIdx = getGradeValue(potentialGrade);
  if (custom) {
    const evaluations = [p1Evals, p2Evals, magEvals, barrelEvals, originEvals];
    selectablePerkNames.splice(0, selectablePerkNames.length, ...custom.swaps.flatMap(index => {
      const perk = evaluations[index].find(p => p.status === 'selectable');
      return perk ? [perk.name.replace(/\b\w/g, c => c.toUpperCase())] : [];
    }));
  }

  if (potIdx > curIdx && selectablePerkNames.length > 0) {
    const perksStr = selectablePerkNames.join(' / ');
    upgradeAdvice = t('upgradeAdvice', { perks: perksStr, grade: potentialGrade });
  }

  const finalGrade = currentGrade;
  const upgradeAvailable = potIdx > curIdx;

  return {
    result: {
      grade: finalGrade,
      customGrading: !!custom,
      matchPercentage: pct,
      matchedPerks: [],
      missingPerks: [],
      notes: sheetWeapon.notes || '',
      wishlistPerks: [],
      upgradeAvailable,
      isPerfect5of5,
      isOmniRoll,
      matchedSlotsCount: matchedSlots,
    },
    potentialGrade,
    upgradeAdvice,
    sheetPerks: { matched: matchedList, missing: missingList, all: allList }
  };
}

/**
 * Evaluates a single weapon tile element, calculates its grade, and returns evaluation metadata.
 */
export function evaluateWeapon(
  weaponName: string,
  itemHash: number,
  perkHashes: number[],
  perksMap: Record<number, { name: string; icon: string }>,
  activeHashes: number[],
  elText: string,
  rawInstanceId: string,
  equippedMasterwork: string,
  ctx: WeaponEvaluationContext,
) {
  const dbRefs = {
    sheetDb: ctx.aegisSheetDb,
    sheetDbPvE: ctx.aegisSheetDbPvE,
    sheetDbPvP: ctx.aegisSheetDbPvP,
  };

  let result: ScoringResult;
  let sheetPerks: SheetPerksGroup | undefined = undefined;
  const sheetWeapon = findAegisWeapon(weaponName, perksMap, activeHashes, elText, itemHash, ctx.aegisSheetDb);
  let bestAlternative: string | undefined = undefined;
  let isBestInClass = false;

  let sheetWeaponPvE: AegisSheetWeapon | null = null;
  let sheetWeaponPvP: AegisSheetWeapon | null = null;
  let sheetPerksPvE: SheetPerksGroup | undefined = undefined;
  let sheetPerksPvP: SheetPerksGroup | undefined = undefined;
  let pveResult: ScoringResult | null = null;
  let pvpResult: ScoringResult | null = null;
  let bestAlternativePvE: string | undefined = undefined;
  let isBestInClassPvE = false;
  let bestAlternativePvP: string | undefined = undefined;
  let isBestInClassPvP = false;

  if (ctx.scoringSource === 'lightgg') {
    const instanceId = rawInstanceId.replace(/^[^0-9]+/, '');
    const grade = ctx.lightggDb[instanceId];
    if (grade) {
      let aegisResult: ScoringResult;
      const useSheet = sheetWeapon && ctx.aegisDbMode !== 'wishlist';
      const useWishlist = ctx.aegisDbMode !== 'spreadsheet';

      let wishlistResult: ScoringResult | null = null;
      if (useWishlist && ctx.wishlistDb && ctx.wishlistDb[itemHash]) {
        wishlistResult = scoreWeapon(itemHash, perkHashes, ctx.wishlistDb, ctx.enhancedToNormalMap);
      }

      if (useSheet) {
        const sheetScore = scoreSheetWeapon(sheetWeapon!, perksMap, activeHashes, ctx, undefined, equippedMasterwork);
        aegisResult = sheetScore.result;
        sheetPerks = sheetScore.sheetPerks;
        aegisResult.upgradeAdvice = sheetScore.upgradeAdvice;
        aegisResult.potentialGrade = sheetScore.potentialGrade;
        if (wishlistResult && wishlistResult.grade) {
          aegisResult.wishlistNotes = wishlistResult.notes;
        }
      } else if (useWishlist && wishlistResult) {
        aegisResult = wishlistResult;
      } else {
        aegisResult = {
          grade: null,
          matchPercentage: 0,
          matchedPerks: [],
          missingPerks: [],
          notes: '',
          wishlistPerks: [],
        };
      }
      result = {
        grade: grade as any,
        matchPercentage: aegisResult.grade ? aegisResult.matchPercentage : 100,
        matchedPerks: aegisResult.matchedPerks,
        missingPerks: aegisResult.missingPerks,
        notes: aegisResult.notes || 'Community popularity rating from Light.gg Roll Appraiser.',
        wishlistPerks: aegisResult.wishlistPerks,
        upgradeAdvice: aegisResult.upgradeAdvice,
        potentialGrade: aegisResult.potentialGrade,
        wishlistNotes: aegisResult.wishlistNotes,
      };
    } else {
      result = {
        grade: null,
        matchPercentage: 0,
        matchedPerks: [],
        missingPerks: [],
        notes: '',
        wishlistPerks: [],
      };
    }
  } else if (ctx.aegisMode === 'both') {
    sheetWeaponPvE = findAegisWeapon(weaponName, perksMap, activeHashes, elText, itemHash, ctx.aegisSheetDbPvE);
    sheetWeaponPvP = findAegisWeapon(weaponName, perksMap, activeHashes, elText, itemHash, ctx.aegisSheetDbPvP);

    const availablePerks = sheetWeaponPvE && sheetWeaponPvP &&
      !sheetWeaponPvE.exoticViability && sheetWeaponPvE.source !== 'Exotic' &&
      !sheetWeaponPvP.exoticViability && sheetWeaponPvP.source !== 'Exotic'
      ? prepareAvailablePerks(perksMap, activeHashes) : undefined;
    let pveGradeRaw = '';
    if (sheetWeaponPvE) {
      const scorePvE = scoreSheetWeapon(sheetWeaponPvE, perksMap, activeHashes, ctx, 'pve', equippedMasterwork, availablePerks);
      pveResult = scorePvE.result;
      sheetPerksPvE = scorePvE.sheetPerks;
      pveResult.potentialGrade = scorePvE.potentialGrade;
      pveResult.upgradeAdvice = scorePvE.upgradeAdvice;

      const isExoticPvE = sheetWeaponPvE.exoticViability || sheetWeaponPvE.source === 'Exotic';
      if (isExoticPvE && sheetWeaponPvE.tier) {
        pveGradeRaw = sheetWeaponPvE.tier.trim();
      } else {
        const formatted = formatRollDisplayGrade({
          activeGrade: pveResult.grade || '',
          potentialGrade: pveResult.potentialGrade || '',
          gradeDisplayMode: ctx.aegisGradeDisplayMode,
          twoTier: ctx.aegisTwoTier,
          archetypeTier: sheetWeaponPvE.tier,
        });
        if (formatted.hasHigherPotential) {
          pveResult.upgradeAvailable = true;
        }
        pveGradeRaw = formatted.displayGrade;
      }

      const catPvE = findWeaponCategory(weaponName, itemHash, ctx.aegisSheetDbPvE);
      const superiorsPvE = findSuperiors(catPvE, sheetWeaponPvE.energy, sheetWeaponPvE.frame, ctx.aegisSheetDbPvE, dbRefs);
      const bestWPvE = superiorsPvE.byBoth || superiorsPvE.byFrame || superiorsPvE.byEnergy;
      if (bestWPvE) {
        if (bestWPvE.name.toLowerCase() === sheetWeaponPvE.name.toLowerCase()) {
          isBestInClassPvE = true;
        } else {
          bestAlternativePvE = `${bestWPvE.name} (${bestWPvE.tier} #${bestWPvE.rank})`;
        }
      }
    }

    let pvpGradeRaw = '';
    if (sheetWeaponPvP) {
      const scorePvP = scoreSheetWeapon(sheetWeaponPvP, perksMap, activeHashes, ctx, 'pvp', equippedMasterwork, availablePerks);
      pvpResult = scorePvP.result;
      sheetPerksPvP = scorePvP.sheetPerks;
      pvpResult.potentialGrade = scorePvP.potentialGrade;
      pvpResult.upgradeAdvice = scorePvP.upgradeAdvice;

      const isExoticPvP = sheetWeaponPvP.exoticViability || sheetWeaponPvP.source === 'Exotic';
      if (isExoticPvP && sheetWeaponPvP.tier) {
        pvpGradeRaw = sheetWeaponPvP.tier.trim();
      } else {
        const formatted = formatRollDisplayGrade({
          activeGrade: pvpResult.grade || '',
          potentialGrade: pvpResult.potentialGrade || '',
          gradeDisplayMode: ctx.aegisGradeDisplayMode,
          twoTier: ctx.aegisTwoTier,
          archetypeTier: sheetWeaponPvP.tier,
        });
        if (formatted.hasHigherPotential) {
          pvpResult.upgradeAvailable = true;
        }
        pvpGradeRaw = formatted.displayGrade;
      }

      const catPvP = findWeaponCategory(weaponName, itemHash, ctx.aegisSheetDbPvP);
      const superiorsPvP = findSuperiors(catPvP, sheetWeaponPvP.energy, sheetWeaponPvP.frame, ctx.aegisSheetDbPvP, dbRefs);
      const bestWPvP = superiorsPvP.byBoth || superiorsPvP.byFrame || superiorsPvP.byEnergy;
      if (bestWPvP) {
        if (bestWPvP.name.toLowerCase() === sheetWeaponPvP.name.toLowerCase()) {
          isBestInClassPvP = true;
        } else {
          bestAlternativePvP = `${bestWPvP.name} (${bestWPvP.tier} #${bestWPvP.rank})`;
        }
      }
    }

    if (pveGradeRaw || pvpGradeRaw) {
      const pveDisplay = pveGradeRaw || '—';
      const pvpDisplay = pvpGradeRaw || '—';
      result = {
        grade: `${pveDisplay} | ${pvpDisplay}`,
        customGrading: !!(pveResult?.customGrading || pvpResult?.customGrading),
        matchPercentage: Math.max(pveResult?.matchPercentage || 0, pvpResult?.matchPercentage || 0),
        matchedPerks: [...(pveResult?.matchedPerks || []), ...(pvpResult?.matchedPerks || [])],
        missingPerks: [],
        notes: pveResult?.notes || pvpResult?.notes || '',
        wishlistPerks: [],
        pveGrade: pveDisplay,
        pvpGrade: pvpDisplay,
        upgradeAvailable: !!(pveResult?.upgradeAvailable || pvpResult?.upgradeAvailable),
        isPerfect5of5: !!(pveResult?.isPerfect5of5 && pvpResult?.isPerfect5of5),
        isOmniRoll: !!(pveResult?.isOmniRoll || pvpResult?.isOmniRoll),
      };
    } else {
      result = {
        grade: null,
        matchPercentage: 0,
        matchedPerks: [],
        missingPerks: [],
        notes: '',
        wishlistPerks: [],
      };
    }
  } else {
    const useSheet = sheetWeapon && ctx.aegisDbMode !== 'wishlist';
    const useWishlist = ctx.aegisDbMode !== 'spreadsheet';

    let wishlistResult: ScoringResult | null = null;
    if (useWishlist && ctx.wishlistDb && ctx.wishlistDb[itemHash]) {
      wishlistResult = scoreWeapon(itemHash, perkHashes, ctx.wishlistDb, ctx.enhancedToNormalMap);
    }

    if (useSheet) {
      const sheetScore = scoreSheetWeapon(sheetWeapon!, perksMap, activeHashes, ctx, undefined, equippedMasterwork);
      result = sheetScore.result;
      sheetPerks = sheetScore.sheetPerks;
      result.upgradeAdvice = sheetScore.upgradeAdvice;
      result.potentialGrade = sheetScore.potentialGrade;
      if (wishlistResult && wishlistResult.grade) {
        result.wishlistNotes = wishlistResult.notes;
      }
    } else if (useWishlist && wishlistResult) {
      result = wishlistResult;
    } else {
      // Spreadsheet only mode but weapon is not in the spreadsheet
      result = {
        grade: null,
        matchPercentage: 0,
        matchedPerks: [],
        missingPerks: [],
        notes: '',
        wishlistPerks: [],
      };
    }
  }

  const hasSheetData = sheetWeapon && ctx.aegisDbMode !== 'wishlist';
  if (hasSheetData) {
    const categoryTab = findWeaponCategory(weaponName, itemHash, ctx.aegisSheetDb);
    const superiors = findSuperiors(categoryTab, sheetWeapon!.energy, sheetWeapon!.frame, ctx.aegisSheetDb, dbRefs);
    const bestW = superiors.byBoth || superiors.byFrame || superiors.byEnergy;
    if (bestW) {
      if (bestW.name.toLowerCase() === sheetWeapon!.name.toLowerCase()) {
        isBestInClass = true;
      } else {
        bestAlternative = `${bestW.name} (${bestW.tier} #${bestW.rank})`;
      }
    }
  }

  const canonicalEnglish = itemHash ? getEnglishWeaponNameFromHash(itemHash) : null;
  const normWName = normName(canonicalEnglish || weaponName);
  const { item: shoppingItem, alt: shoppingAlt } = resolveShoppingItem(ctx.aegisShoppingDb, null, normWName, itemHash);
  const { item: shoppingItemPvE, alt: shoppingAltPvE } = resolveShoppingItem(ctx.aegisShoppingDbPvE, ctx.aegisShoppingDb, normWName, itemHash);
  const { item: shoppingItemPvP, alt: shoppingAltPvP } = resolveShoppingItem(ctx.aegisShoppingDbPvP, null, normWName, itemHash);

  const dualInfo: DualSheetInfo | undefined = ctx.aegisMode === 'both' ? {
    sheetWeaponPvE,
    sheetWeaponPvP,
    sheetPerksPvE,
    sheetPerksPvP,
    pveResult,
    pvpResult,
    bestAlternativePvE,
    bestAlternativePvP,
    isBestInClassPvE,
    isBestInClassPvP,
    shoppingItemPvE,
    shoppingAltPvE,
    shoppingItemPvP,
    shoppingAltPvP,
  } : undefined;

  return {
    result, sheetPerks, sheetWeapon, bestAlternative,
    isBestInClass, sheetWeaponPvE, sheetWeaponPvP, sheetPerksPvE,
    sheetPerksPvP, pveResult, pvpResult, bestAlternativePvE,
    bestAlternativePvP, isBestInClassPvE, isBestInClassPvP, hasSheetData,
    normWName, shoppingItem, shoppingAlt, shoppingItemPvE,
    shoppingAltPvE, shoppingItemPvP, shoppingAltPvP, dualInfo,
  };
}
