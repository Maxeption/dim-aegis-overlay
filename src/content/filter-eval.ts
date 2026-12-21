import { rollGradeDisplay } from '../grade-colors';
import { t } from '../i18n';
import { AegisChaseItem, AegisSheetDatabase, BadgeActivityMode, WeaponEvaluationPayload } from '../types';
import { compareGrades } from './grade-format';
import { normName } from './normalize';

export interface FilterEvalContext {
  aegisMode: 'pve' | 'pvp' | 'both';
  aegisBadgeActivityMode: BadgeActivityMode;
  chaseList: Record<string, AegisChaseItem>;
  sheetDb: AegisSheetDatabase | null;
  sheetDbPvE: AegisSheetDatabase | null;
  sheetDbPvP: AegisSheetDatabase | null;
}

export function matchesAegisFilter(
  targetQuery: string,
  data: WeaponEvaluationPayload | undefined,
  ctx: FilterEvalContext
): boolean {
  const result = data?.result;
  const grade = result?.grade?.toLowerCase() || '';
  const isArmor = grade.includes('/');

  const effectiveFilterMode = (ctx.aegisMode === 'both' && ctx.aegisBadgeActivityMode !== 'follow')
    ? ctx.aegisBadgeActivityMode
    : ctx.aegisMode;

  const shoppingItem = effectiveFilterMode === 'pvp'
    ? data?.shoppingItemPvP
    : (effectiveFilterMode === 'both'
      ? (data?.shoppingItemPvE || data?.shoppingItemPvP || data?.shoppingItem)
      : (data?.shoppingItemPvE || data?.shoppingItem));
  const shoppingAlt = effectiveFilterMode === 'pvp'
    ? data?.shoppingAltPvP
    : (effectiveFilterMode === 'both'
      ? (data?.shoppingAltPvE || data?.shoppingAltPvP || data?.shoppingAlt)
      : (data?.shoppingAltPvE || data?.shoppingAlt));
  const sheetW = effectiveFilterMode === 'pvp'
    ? (data?.sheetWeaponPvP || data?.sheetWeapon)
    : (effectiveFilterMode === 'both'
      ? (data?.sheetWeaponPvE || data?.sheetWeaponPvP || data?.sheetWeapon)
      : (data?.sheetWeaponPvE || data?.sheetWeapon));
  const weaponName = (data?.name || '').toLowerCase().trim();
  const isBestInClass = !!(effectiveFilterMode === 'pvp'
    ? data?.isBestInClassPvP
    : (effectiveFilterMode === 'both'
      ? (data?.isBestInClassPvE || data?.isBestInClassPvP || data?.isBestInClass)
      : (data?.isBestInClassPvE || data?.isBestInClass)));

  if (isArmor) {
    let cleanQuery = targetQuery;
    if (targetQuery.startsWith('a:') || targetQuery.startsWith('armor:')) {
      cleanQuery = targetQuery.startsWith('a:') ? targetQuery.substring(2) : targetQuery.substring(6);
    }

    const parts = grade.split('/');
    const rating2 = parts[0];
    const rating4 = parts[1];

    if (cleanQuery.startsWith('2p:') || cleanQuery.startsWith('2piece:')) {
      const targetRank = cleanQuery.startsWith('2p:') ? cleanQuery.substring(3) : cleanQuery.substring(7);
      return compareGrades(rating2, targetRank);
    }
    if (cleanQuery.startsWith('4p:') || cleanQuery.startsWith('4piece:')) {
      const targetRank = cleanQuery.startsWith('4p:') ? cleanQuery.substring(3) : cleanQuery.substring(7);
      return compareGrades(rating4, targetRank);
    }
    if (cleanQuery.includes('/')) {
      return grade === cleanQuery;
    }
    return compareGrades(rating2, cleanQuery) || compareGrades(rating4, cleanQuery);
  }

  if (targetQuery.startsWith('a:') || targetQuery.startsWith('armor:')) {
    return false;
  }

  const isSplit = grade.includes('|');
  const pvePart = rollGradeDisplay(result?.pveGrade || (isSplit ? grade.split('|')[0] : ''));
  const pvpPart = rollGradeDisplay(result?.pvpGrade || (isSplit ? grade.split('|')[1] : ''));
  const useSplitFilter = isSplit && effectiveFilterMode === 'both';
  const scopedSubResult = (ctx.aegisMode === 'both' && ctx.aegisBadgeActivityMode !== 'follow')
    ? (ctx.aegisBadgeActivityMode === 'pve' ? data?.pveResult : data?.pvpResult)
    : result;

  const weaponRank = sheetW?.tier || '';
  const perkRank = useSplitFilter
    ? ''
    : (isSplit ? (effectiveFilterMode === 'pve' ? pvePart : pvpPart) : rollGradeDisplay(grade));
  const effectiveSingleGrade = isSplit
    ? (effectiveFilterMode === 'pve' ? (result?.pveGrade || grade.split('|')[0]).toLowerCase().trim() : (result?.pvpGrade || grade.split('|')[1]).toLowerCase().trim())
    : grade;

  if (targetQuery === '5/5' || targetQuery === 'perfect' || targetQuery === '5of5' || targetQuery === 'godroll') {
    return !!scopedSubResult?.isPerfect5of5;
  }
  if (targetQuery === 'omni' || targetQuery === 'master' || targetQuery === 'allperks') {
    return !!scopedSubResult?.isOmniRoll;
  }
  if (targetQuery === 'upgradeable' || targetQuery === 'upgradable' || targetQuery === 'upgrade') {
    return !!scopedSubResult?.upgradeAvailable;
  }
  if (targetQuery === 'god') {
    return useSplitFilter
      ? (compareGrades(pvePart, '>=s') || compareGrades(pvpPart, '>=s'))
      : compareGrades(perkRank, '>=s');
  }
  if (targetQuery === 'bis' || targetQuery === 'bestinclass') {
    return isBestInClass;
  }
  if (targetQuery === 'chase') {
    return !!ctx.chaseList[normName(weaponName)];
  }
  if (targetQuery.startsWith('pve:')) {
    const q = targetQuery.substring(4);
    return compareGrades(pvePart, q);
  }
  if (targetQuery.startsWith('pvp:')) {
    const q = targetQuery.substring(4);
    return compareGrades(pvpPart, q);
  }
  if (targetQuery === 'shopping' || targetQuery === 'shop') {
    return !!shoppingItem;
  }
  if (targetQuery === 'shopping:high' || targetQuery === 'priority:1' || targetQuery === 'priority:high') {
    return shoppingItem?.priority === 'high';
  }
  if (targetQuery === 'shopping:ready') {
    return !!shoppingItem && (useSplitFilter ? (compareGrades(pvePart, '>=a') || compareGrades(pvpPart, '>=a')) : compareGrades(perkRank, '>=a'));
  }
  if (targetQuery === 'shopping:farm' || targetQuery === 'shopping:suboptimal') {
    return !!shoppingItem && !(useSplitFilter ? (compareGrades(pvePart, '>=a') || compareGrades(pvpPart, '>=a')) : compareGrades(perkRank, '>=a'));
  }
  if (targetQuery === 'shopping:alt' || targetQuery === 'shopping:alternative') {
    return !!shoppingAlt;
  }
  if (targetQuery.startsWith('s:') || targetQuery.startsWith('source:')) {
    const targetSource = targetQuery.startsWith('s:') ? targetQuery.substring(2) : targetQuery.substring(7);
    const itemSource = sheetW?.source || (ctx.sheetDb?.weapons[weaponName]?.source) || (ctx.sheetDbPvE?.weapons[weaponName]?.source) || (ctx.sheetDbPvP?.weapons[weaponName]?.source) || '';
    return itemSource.toLowerCase().includes(targetSource.toLowerCase());
  }
  if (targetQuery.startsWith('w:') || targetQuery.startsWith('weapon:')) {
    const targetRank = targetQuery.startsWith('w:') ? targetQuery.substring(2) : targetQuery.substring(7);
    return compareGrades(weaponRank, targetRank);
  }
  if (targetQuery.startsWith('p:') || targetQuery.startsWith('perk:')) {
    const targetRank = targetQuery.startsWith('p:') ? targetQuery.substring(2) : targetQuery.substring(5);
    return useSplitFilter
      ? (compareGrades(pvePart, targetRank) || compareGrades(pvpPart, targetRank))
      : compareGrades(perkRank, targetRank);
  }
  return useSplitFilter
    ? (compareGrades(pvePart, targetQuery) || compareGrades(pvpPart, targetQuery))
    : (compareGrades(effectiveSingleGrade, targetQuery) || compareGrades(weaponRank, targetQuery) || compareGrades(perkRank, targetQuery));
}

export function getAegisFilterLabel(targetQuery: string): string {
  const q = targetQuery.toLowerCase().trim();
  if (q === '5/5' || q === 'perfect' || q === '5of5' || q === 'godroll') return t('perfectRollFilter');
  if (q === 'omni' || q === 'master' || q === 'allperks') return t('omniRollFilter');
  if (q === 'god') return t('godRolls');
  if (q === 'upgrade' || q === 'upgradeable') return t('upgradeable');
  if (q === 'chase') return t('chaseList');
  if (q === 'shopping' || q === 'shop') return t('shoppingList');
  if (q === 'shopping:high' || q === 'priority:1' || q === 'priority:high') return t('priorityHigh');
  if (q === 'shopping:ready') return t('statusReady');
  if (q === 'shopping:farm' || q === 'shopping:suboptimal') return t('statusSuboptimal');
  if (q === 'shopping:alt' || q === 'shopping:alternative') return t('viableAlternatives');
  if (q === 'bis' || q === 'bestinclass') return t('bestInClass');
  if (q === 'meta') return 'Meta Tier';

  if (q.startsWith('s:') || q.startsWith('source:')) {
    const src = q.startsWith('s:') ? q.substring(2) : q.substring(7);
    return `Source: ${src}`;
  }

  const parts = q.split(':');
  if (parts.length >= 2) {
    const type = parts[0];
    const rank = parts[parts.length - 1];
    let op = ' = ';
    if (rank.startsWith('>=')) op = ' >= ';
    else if (rank.startsWith('<=')) op = ' <= ';
    else if (rank.startsWith('>')) op = ' > ';
    else if (rank.startsWith('<')) op = ' < ';
    const cleanRank = rank.replace(/^(>=|<=|>|<)/, '').toUpperCase();

    let typeLabel = 'Perk';
    if (type === 'w' || type === 'weapon') typeLabel = 'Weapon';
    else if (type === 'pve') typeLabel = 'PvE';
    else if (type === 'pvp') typeLabel = 'PvP';
    else if (type === 'a' || type === 'armor') {
      if (q.includes('2p') || q.includes('2piece')) typeLabel = 'Armor 2pc';
      else if (q.includes('4p') || q.includes('4piece')) typeLabel = 'Armor 4pc';
      else typeLabel = 'Armor';
    }
    return `${typeLabel}${op}${cleanRank}`;
  }

  return q.toUpperCase();
}
