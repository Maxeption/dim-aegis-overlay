import { gradeValue as getGradeValue } from '../grading';
import { displayGrade } from '../grade-colors';

/**
 * Extracts the primary grade letter from a display grade string (handles single tier, 2-tier, and exotics).
 */
export function getGradeLetterFromDisplay(gradeStr: string): string {
  return displayGrade(gradeStr).charAt(0).toLowerCase() || 'none';
}

export interface FormatRollDisplayGradeParams {
  activeGrade: string;
  potentialGrade?: string;
  gradeDisplayMode: 'equipped' | 'dual' | 'potential';
  twoTier: boolean;
  archetypeTier?: string;
  isArmor?: boolean;
}

export interface FormatRollDisplayGradeResult {
  displayGrade: string;
  displayRollGrade: string;
  hasHigherPotential: boolean;
}

/**
 * Formats an equipped/potential roll grade string according to display mode and 2-tier settings.
 */
export function formatRollDisplayGrade({
  activeGrade,
  potentialGrade,
  gradeDisplayMode,
  twoTier,
  archetypeTier,
  isArmor,
}: FormatRollDisplayGradeParams): FormatRollDisplayGradeResult {
  const hasHigherPotential = !!(
    potentialGrade &&
    potentialGrade !== activeGrade &&
    getGradeValue(potentialGrade) > getGradeValue(activeGrade)
  );

  let displayRollGrade = activeGrade;
  if (hasHigherPotential && gradeDisplayMode === 'dual') {
    displayRollGrade = `${activeGrade}➔${potentialGrade}`;
  } else if (hasHigherPotential && gradeDisplayMode === 'potential') {
    displayRollGrade = potentialGrade!;
  }

  let formatted = displayRollGrade;
  if (twoTier && !isArmor && archetypeTier && displayRollGrade) {
    formatted = `${archetypeTier.trim()}${displayRollGrade}`;
  }

  return {
    displayGrade: formatted,
    displayRollGrade,
    hasHigherPotential,
  };
}

export function compareGrades(itemGrade: string, queryStr: string): boolean {
  const normalizedGrade = itemGrade.toLowerCase().trim();

  // If it's a dual grade string like "f➔s+" or "bf➔s+", check if either equipped or potential grade matches
  if (normalizedGrade.includes('➔')) {
    const parts = normalizedGrade.split('➔');
    const equippedPart = parts[0];
    const potentialPart = parts[1];
    return compareGrades(equippedPart, queryStr) || compareGrades(potentialPart, queryStr);
  }

  const isArmor = normalizedGrade.includes('/');
  const isTwoTier = !isArmor && (normalizedGrade.length > 2 || (normalizedGrade.length === 2 && !normalizedGrade.endsWith('+') && !normalizedGrade.endsWith('-')));
  const rollGradePart = isTwoTier ? normalizedGrade.substring(1) : normalizedGrade;
  const archTierPart = isTwoTier ? normalizedGrade.charAt(0) : '';

  const match = queryStr.match(/^([><]=?|==?)(.+)$/);

  if (match) {
    const op = match[1];
    const targetRank = match[2].trim().toLowerCase();
    const valItem = getGradeValue(rollGradePart) || getGradeValue(normalizedGrade);
    const valTarget = getGradeValue(targetRank);

    if (op === '>=') return valItem >= valTarget;
    if (op === '>') return valItem > valTarget;
    if (op === '<=') return valItem <= valTarget;
    if (op === '<') return valItem < valTarget;
    if (op === '=' || op === '==') {
      return normalizedGrade === targetRank || rollGradePart === targetRank || (isTwoTier && archTierPart === targetRank);
    }
  }

  const qLow = queryStr.toLowerCase().trim();
  return normalizedGrade === qLow || rollGradePart === qLow || (isTwoTier && archTierPart === qLow) || normalizedGrade.startsWith(qLow);
}
