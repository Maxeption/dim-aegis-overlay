import { defaultGradeSettings, normalizeGradeSettings, evaluateCustomRoll, GradeSettings } from '../grading';
import { setGradeColors, setBadgeColor, resolveBadgeColor, setTileGlow, resolveTileGlow, applyGradeColors, applyGradeGlow } from '../grade-colors';
import { resolveActivityMode } from '../activity-mode';
import { normalizeBadgeSize, normalizeBadgeVisibility, BadgeVisibilitySettings } from '../badge-presentation';
import { initLanguage, getCurrentLanguage } from '../i18n';
import { resetRequestedNames } from '../hash-translator';
import { applyEvaluationLocale, EvaluationLocaleBundle } from '../evaluation-i18n';
import {
  AegisChaseItem,
  AegisSheetDatabase,
  AegisShoppingDatabase,
  BadgeActivityMode,
  TooltipPerk,
  WeaponEvaluationPayload,
  WishlistDatabase,
} from '../types';
import { ArmorLookupContext } from './armor-matching';
import { IS_WINNOWER_HOST } from './host';
import { clearSuperiorsCache } from './weapon-lookup';
import { evaluateWeapon, SheetScoringContext, WeaponEvaluationContext } from './sheet-scoring';

export interface PlayerOwnedItemInfo {
  name: string;
  grade: string;
  element: HTMLElement;
  isPerfect: boolean;
  hash: number;
  armorPerks?: string[];
  armorStats?: Record<string, number>;
  matchedPerks?: TooltipPerk[];
  perkHashes?: number[];
  equippedMasterwork?: string;
  instanceId?: string;
  potentialGrade?: string;
  upgradeAvailable?: boolean;
  isOmniRoll?: boolean;
  isPerfect5of5?: boolean;
}

export interface OwnedItem {
  instanceId: string;
  name: string;
  hash: number;
  perkHashes: number[];
  perkNames: string[];
}

export interface InventoryEvaluationEntry {
  signature: (string | number | null)[];
  value: ReturnType<typeof evaluateWeapon>;
  perkHashes: number[];
  perksMap: Record<number, { name: string; icon: string }>;
  perkNames: string[];
  activeHashes: number[];
  perkIcons: [string, string][];
}

export interface PossiblePerksEntry {
  barrels: string[];
  mags: string[];
  perk1s: string[];
  perk2s: string[];
  origins: string[];
  isFromManifest?: boolean;
}

/** Strongly typed, GC-safe storage for weapon/armor evaluation data attached to DOM tiles */
export const weaponDataMap = new WeakMap<HTMLElement, WeaponEvaluationPayload>();
export const inventoryEvaluations = new Map<string, InventoryEvaluationEntry>();
export const winnowerPinBoundBadges = new WeakSet<HTMLElement>();
export const hoverBoundItems = new WeakSet<HTMLElement>();
export const boundPopupTitles = new WeakSet<HTMLElement>();
export const customGradeCache = new Map<string, ReturnType<typeof evaluateCustomRoll>>();
export const playerVaultInventory = new Map<string, PlayerOwnedItemInfo[]>();
export const ownedItemsMap = new Map<string, OwnedItem>();
export const expandedShoppingCards = new Set<string>();
export const expandedChaseWeapons = new Set<string>();
export const requestedWeapons = new Set<string>();
export const failedWeaponRequests = new Map<string, number>();

export interface ContentState {
  wishlistDb: WishlistDatabase;
  enhancedToNormalMap: Record<number, number>;
  scoringSource: string;
  aegisLayoutSide: string;
  aegisPerkOrder: 'sheet' | 'owned';
  aegisDbMode: string;
  aegisTwoTier: boolean;
  aegisBadgeColor: ReturnType<typeof resolveBadgeColor>;
  aegisTileGlow: ReturnType<typeof resolveTileGlow>;
  aegisBadgePosition: 'bottom-left' | 'top-left' | 'top-right' | 'bottom-right';
  aegisBadgeStyle: 'classic' | 'pill' | 'notch' | 'footer';
  aegisUpgradeStyle: 'circle' | 'triangle' | 'chevron' | 'none';
  aegisBadgeScale: number;
  aegisBadgeVisibility: BadgeVisibilitySettings;
  aegisFadeHover: boolean;
  aegisGradeDisplayMode: 'equipped' | 'dual' | 'potential';
  aegisHoverEnabled: boolean;
  aegisArmorSource: string;
  aegisMode: 'pve' | 'pvp' | 'both';
  savedAegisMode: 'pve' | 'pvp' | 'both';
  aegisBadgeActivityMode: BadgeActivityMode;
  gradeSettings: GradeSettings;
  storedGradeSettings: unknown;
  gradePalette: unknown;
  paletteFrame: number;
  aegisCompactPerksMatrix: boolean;
  aegisPopupSummaryMode: 'full' | 'badge' | 'hidden';
  aegisAutoMaxHeight: boolean;
  aegisTooltipWidthMode: 'auto' | 'fixed';
  aegisTooltipWidth: number;
  aegisArmoryEnabled: boolean;
  lightggDb: Record<string, string>;
  aegisSheetDb: AegisSheetDatabase | null;
  aegisSheetDbPvE: AegisSheetDatabase | null;
  aegisSheetDbPvP: AegisSheetDatabase | null;
  aegisShoppingDb: AegisShoppingDatabase | null;
  aegisShoppingDbPvE: AegisShoppingDatabase | null;
  aegisShoppingDbPvP: AegisShoppingDatabase | null;
  hoveredElement: HTMLElement | null;
  nameToHash: Record<string, number>;
  perkNameToIcon: Record<string, string>;
  perkNameToHash: Record<string, number>;
  weaponPossiblePerksCache: Record<string, PossiblePerksEntry>;
  activeDetailsTimeout: ReturnType<typeof setTimeout> | null;
  completedWeapons: Record<string, boolean>;
  chaseList: Record<string, AegisChaseItem>;
  activeTab: string;
  shoppingTypeFilter: 'all' | 'weapon' | 'armor';
  shoppingRarityFilter: 'all' | 'legendary' | 'exotic';
  shoppingPriorityFilter: 'all' | 'high' | 'medium' | 'low' | 'niche';
  shoppingStatusFilter: 'all' | 'ready' | 'suboptimal' | 'missing';
  currentChaseSearchQuery: string;
}

export const contentState: ContentState = {
  wishlistDb: {},
  enhancedToNormalMap: {},
  scoringSource: 'aegis',
  aegisLayoutSide: 'side',
  aegisPerkOrder: 'sheet',
  aegisDbMode: 'both',
  aegisTwoTier: false,
  aegisBadgeColor: resolveBadgeColor(undefined),
  aegisTileGlow: resolveTileGlow(undefined),
  aegisBadgePosition: 'bottom-left',
  aegisBadgeStyle: 'classic',
  aegisUpgradeStyle: 'circle',
  aegisBadgeScale: 100,
  aegisBadgeVisibility: normalizeBadgeVisibility(null),
  aegisFadeHover: false,
  aegisGradeDisplayMode: 'equipped',
  aegisHoverEnabled: true,
  aegisArmorSource: 'lowco',
  aegisMode: 'pve',
  savedAegisMode: 'pve',
  aegisBadgeActivityMode: 'follow',
  gradeSettings: defaultGradeSettings(),
  storedGradeSettings: undefined,
  gradePalette: undefined,
  paletteFrame: 0,
  aegisCompactPerksMatrix: false,
  aegisPopupSummaryMode: 'full',
  aegisAutoMaxHeight: true,
  aegisTooltipWidthMode: 'fixed',
  aegisTooltipWidth: 280,
  aegisArmoryEnabled: true,
  lightggDb: {},
  aegisSheetDb: null,
  aegisSheetDbPvE: null,
  aegisSheetDbPvP: null,
  aegisShoppingDb: null,
  aegisShoppingDbPvE: null,
  aegisShoppingDbPvP: null,
  hoveredElement: null,
  nameToHash: {},
  perkNameToIcon: {},
  perkNameToHash: {},
  weaponPossiblePerksCache: {},
  activeDetailsTimeout: null,
  completedWeapons: {},
  chaseList: {},
  activeTab: 'explorer',
  shoppingTypeFilter: 'all',
  shoppingRarityFilter: 'all',
  shoppingPriorityFilter: 'all',
  shoppingStatusFilter: 'all',
  currentChaseSearchQuery: '',
};

export function getScoringContext(): SheetScoringContext {
  return {
    aegisMode: contentState.aegisMode,
    scoringSource: contentState.scoringSource,
    gradeSettings: contentState.gradeSettings,
    enhancedToNormalMap: contentState.enhancedToNormalMap,
    perkNameToIcon: contentState.perkNameToIcon,
    customGradeCache,
  };
}

export function getWeaponEvaluationContext(): WeaponEvaluationContext {
  return {
    ...getScoringContext(),
    aegisDbMode: contentState.aegisDbMode,
    aegisTwoTier: contentState.aegisTwoTier,
    aegisGradeDisplayMode: contentState.aegisGradeDisplayMode,
    wishlistDb: contentState.wishlistDb,
    lightggDb: contentState.lightggDb,
    aegisSheetDb: contentState.aegisSheetDb,
    aegisSheetDbPvE: contentState.aegisSheetDbPvE,
    aegisSheetDbPvP: contentState.aegisSheetDbPvP,
    aegisShoppingDb: contentState.aegisShoppingDb,
    aegisShoppingDbPvE: contentState.aegisShoppingDbPvE,
    aegisShoppingDbPvP: contentState.aegisShoppingDbPvP,
  };
}

export function getArmorLookupContext(): ArmorLookupContext {
  return {
    mode: contentState.aegisMode,
    armorSource: contentState.aegisArmorSource,
    sheetDb: contentState.aegisSheetDb,
    sheetDbPvE: contentState.aegisSheetDbPvE,
    sheetDbPvP: contentState.aegisSheetDbPvP,
  };
}

export function applyTooltipWidthStyles() {
  if (contentState.aegisTooltipWidthMode === 'auto') {
    document.documentElement.style.setProperty('--aegis-tooltip-width', '280px');
    document.documentElement.style.setProperty('--aegis-tooltip-min-width', '0px');
    document.documentElement.style.setProperty('--aegis-tooltip-max-width', 'calc(100vw - 28px)');
    document.documentElement.style.setProperty('--aegis-side-panel-width', '320px');
  } else {
    const w = typeof contentState.aegisTooltipWidth === 'number' ? contentState.aegisTooltipWidth : 280;
    document.documentElement.style.setProperty('--aegis-tooltip-width', `${w}px`);
    document.documentElement.style.setProperty('--aegis-tooltip-min-width', `${w}px`);
    document.documentElement.style.setProperty('--aegis-tooltip-max-width', `min(${w}px, calc(100vw - 28px))`);
    document.documentElement.style.setProperty('--aegis-side-panel-width', `${w}px`);
  }
}

let evaluationLocaleRequestToken = 0;
let evaluationLocaleApplyQueue: Promise<void> = Promise.resolve();

export async function refreshEvaluationLocale(
  force = false,
  reprocess = true,
  onReprocess?: () => void
): Promise<void> {
  const token = ++evaluationLocaleRequestToken;
  const locale = getCurrentLanguage();
  let bundle: EvaluationLocaleBundle | null = null;

  if (locale !== 'en') {
    bundle = await new Promise<EvaluationLocaleBundle | null>((resolve) => {
      chrome.runtime.sendMessage({ action: 'getEvaluationLocale', locale, force }, (response) => {
        if (chrome.runtime.lastError || !response?.success) {
          resolve(null);
          return;
        }
        resolve(response.bundle || null);
      });
    });
  }

  if (token !== evaluationLocaleRequestToken) return;
  evaluationLocaleApplyQueue = evaluationLocaleApplyQueue.catch(() => {}).then(async () => {
    if (token !== evaluationLocaleRequestToken) return;
    const uniqueDbs = Array.from(
      new Set([contentState.aegisSheetDb, contentState.aegisSheetDbPvE, contentState.aegisSheetDbPvP].filter((db): db is AegisSheetDatabase => db !== null && db !== undefined))
    );
    const shoppingDbs = [contentState.aegisShoppingDb, contentState.aegisShoppingDbPvE, contentState.aegisShoppingDbPvP];
    let isFirst = true;
    for (const db of uniqueDbs) {
      await applyEvaluationLocale(db, bundle, isFirst ? shoppingDbs : undefined);
      isFirst = false;
    }
    if (uniqueDbs.length === 0) await applyEvaluationLocale(null, bundle, shoppingDbs);
    if (token === evaluationLocaleRequestToken && reprocess) onReprocess?.();
  });
  await evaluationLocaleApplyQueue;
}

/**
 * Chase cards created before optional component filters were introduced used the
 * first spreadsheet barrel/mag/origin as an implicit requirement. Clear only
 * those untouched defaults; deliberately chosen alternatives are preserved.
 */
export function clearLegacyDefaultChaseFilters(): boolean {
  if (!contentState.aegisSheetDb?.weapons) return false;
  let changed = false;
  const firstRecommendation = (value: string) => value.split(/[\/\n,]+/).map(part => part.trim()).find(Boolean) || '';
  for (const item of Object.values(contentState.chaseList)) {
    const weapon = contentState.aegisSheetDb.weapons[item.name.toLowerCase().trim()];
    if (!weapon) continue;
    for (const [key, recommendation] of [
      ['barrel', firstRecommendation(weapon.barrel)],
      ['mag', firstRecommendation(weapon.mag)],
      ['origin', firstRecommendation(weapon.origin)],
    ] as const) {
      if (recommendation && item[key] === recommendation) {
        item[key] = '';
        changed = true;
      }
    }
  }
  return changed;
}

export interface StorageSyncCallbacks {
  onReprocessAll: () => void;
  onScheduleBadgePresentation: () => void;
  onRenderResults: () => void;
  onRebuildLanguageUi: () => void;
  onUpdateExplorerTitles: () => void;
  onEvaluateFiltering: () => void;
  onHideTooltip: () => void;
  onRemoveArmory: () => void;
  onShowWelcome: () => void;
  onShowPostUpdateNotice: (version: string) => void;
  onInitExplorer: () => void;
  onClearHoverTimer: () => void;
  onUpdateRegistries: (perkRegistry: Record<string, { name: string; icon: string }>) => void;
  onUpdateWishlistHashes: () => void;
  hasActiveFilter: () => boolean;
}

export function initStorageSync(callbacks: StorageSyncCallbacks) {
  chrome.storage.local.get(
    [
      'wishlistData', 'enhancedToNormal', 'scoringSource', 'lightggData',
      'aegisSheetDb', 'aegisSheetDbPvE', 'aegisSheetDbPvP',
      'aegisShoppingDb', 'aegisShoppingDbPvE', 'aegisShoppingDbPvP',
      'perkRegistry', 'aegisLayoutSide', 'aegisPerkOrder', 'aegisDbMode',
      'aegisMode', 'aegisBadgeActivityMode', 'aegisTwoTier', 'aegisTwoTierColors',
      'aegisBadgeColor', 'aegisMaxTierGlow', 'aegisTileGlow', 'aegisBadgePosition',
      'aegisBadgeStyle', 'aegisUpgradeStyle', 'aegisBadgeScale', 'aegisBadgeSize',
      'aegisBadgeVisibility', 'aegisFadeHover', 'aegisGradeDisplayMode',
      'aegisHoverEnabled', 'aegisCompactPerksMatrix', 'aegisPopupSummaryMode',
      'aegisArmoryEnabled', 'aegisAutoMaxHeight', 'aegisTooltipWidthMode',
      'aegisTooltipWidth', 'aegisArmorSource', 'aegisCompletedWeapons',
      'aegisChaseList', 'aegisWelcomeDismissed', 'aegisPendingUpdateNoticeVersion',
      'aegisLanguage', 'aegisGradeSettings', 'aegisGradeColors',
    ],
    (res) => {
      initLanguage(res.aegisLanguage);
      contentState.storedGradeSettings = res.aegisGradeSettings;
      contentState.gradePalette = res.aegisGradeColors;
      contentState.gradeSettings = normalizeGradeSettings(contentState.storedGradeSettings, contentState.gradePalette);
      customGradeCache.clear();
      setGradeColors(contentState.gradeSettings);
      contentState.wishlistDb = res.wishlistData || {};
      contentState.enhancedToNormalMap = res.enhancedToNormal || {};
      contentState.completedWeapons = res.aegisCompletedWeapons || {};
      contentState.chaseList = res.aegisChaseList || {};
      contentState.scoringSource = res.scoringSource || 'aegis';
      contentState.aegisLayoutSide = res.aegisLayoutSide || 'side';
      contentState.aegisPerkOrder = res.aegisPerkOrder || 'sheet';
      contentState.aegisDbMode = res.aegisDbMode || 'both';
      contentState.savedAegisMode = res.aegisMode || 'pve';
      contentState.aegisMode = resolveActivityMode(contentState.scoringSource, contentState.savedAegisMode);
      contentState.aegisBadgeActivityMode = (res.aegisBadgeActivityMode === 'pve' || res.aegisBadgeActivityMode === 'pvp') ? res.aegisBadgeActivityMode : 'follow';
      contentState.aegisTwoTier = res.aegisTwoTier || false;
      contentState.aegisBadgeColor = resolveBadgeColor(res.aegisBadgeColor, res.aegisTwoTierColors);
      contentState.aegisTileGlow = resolveTileGlow(res.aegisTileGlow, res.aegisMaxTierGlow);
      setTileGlow(contentState.aegisTileGlow);
      setBadgeColor(contentState.aegisTwoTier ? contentState.aegisBadgeColor : 'perk');
      contentState.aegisBadgePosition = res.aegisBadgePosition || 'bottom-left';
      contentState.aegisBadgeStyle = (res.aegisBadgeStyle === 'pill' || res.aegisBadgeStyle === 'notch' || res.aegisBadgeStyle === 'footer') ? res.aegisBadgeStyle : 'classic';
      contentState.aegisUpgradeStyle = (res.aegisUpgradeStyle === 'triangle' || res.aegisUpgradeStyle === 'chevron' || res.aegisUpgradeStyle === 'none') ? res.aegisUpgradeStyle : 'circle';
      contentState.aegisBadgeScale = typeof res.aegisBadgeScale === 'number' ? res.aegisBadgeScale : 100;
      contentState.aegisBadgeVisibility = normalizeBadgeVisibility(res.aegisBadgeVisibility);
      document.documentElement.style.setProperty('--aegis-badge-size', String(normalizeBadgeSize(res.aegisBadgeSize) / 100));
      document.documentElement.style.setProperty('--aegis-badge-scale', (contentState.aegisBadgeScale / 100).toString());
      contentState.aegisFadeHover = res.aegisFadeHover === true;
      contentState.aegisGradeDisplayMode = res.aegisGradeDisplayMode || 'equipped';
      document.documentElement.style.setProperty('--aegis-split-footer-height', contentState.aegisGradeDisplayMode === 'dual' ? '25px' : '16px');
      contentState.aegisHoverEnabled = res.aegisHoverEnabled !== false;
      contentState.aegisCompactPerksMatrix = res.aegisCompactPerksMatrix === true;
      contentState.aegisPopupSummaryMode = res.aegisPopupSummaryMode || 'full';
      contentState.aegisArmoryEnabled = res.aegisArmoryEnabled !== false;
      contentState.aegisAutoMaxHeight = res.aegisAutoMaxHeight !== false;
      contentState.aegisTooltipWidthMode = res.aegisTooltipWidthMode || 'fixed';
      contentState.aegisTooltipWidth = typeof res.aegisTooltipWidth === 'number' ? res.aegisTooltipWidth : 280;
      applyTooltipWidthStyles();
      contentState.aegisArmorSource = res.aegisArmorSource || 'lowco';
      contentState.lightggDb = res.lightggData || {};
      contentState.aegisSheetDb = res.aegisSheetDb || null;
      contentState.aegisSheetDbPvE = res.aegisSheetDbPvE || null;
      contentState.aegisSheetDbPvP = res.aegisSheetDbPvP || null;
      contentState.aegisShoppingDb = res.aegisShoppingDb || null;
      contentState.aegisShoppingDbPvE = res.aegisShoppingDbPvE || null;
      contentState.aegisShoppingDbPvP = res.aegisShoppingDbPvP || null;
      if (clearLegacyDefaultChaseFilters()) {
        chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
      }
      callbacks.onUpdateWishlistHashes();
      callbacks.onUpdateRegistries(res.perkRegistry || {});
      callbacks.onReprocessAll();
      void refreshEvaluationLocale(false, true, callbacks.onReprocessAll);
      if (!IS_WINNOWER_HOST) {
        callbacks.onInitExplorer(); // DIM-only: Winnower has its own weapon browser
      }

      if (res.aegisWelcomeDismissed) {
        document.querySelector('.aegis-welcome-backdrop')?.remove();
        if (typeof res.aegisPendingUpdateNoticeVersion === 'string' && res.aegisPendingUpdateNoticeVersion) {
          callbacks.onShowPostUpdateNotice(res.aegisPendingUpdateNoticeVersion);
        }
      } else {
        callbacks.onShowWelcome();
      }
    }
  );

  // Watch for changes in storage (e.g. manual sync from settings popup)
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local') {
      if (changes.aegisPendingUpdateNoticeVersion && !changes.aegisPendingUpdateNoticeVersion.newValue) {
        document.querySelector('.aegis-update-notice')?.remove();
      }
      let changed = false;
      let presentationChanged = false;
      if (changes.aegisBadgeColor) {
        contentState.aegisBadgeColor = resolveBadgeColor(changes.aegisBadgeColor.newValue);
        setBadgeColor(contentState.aegisTwoTier ? contentState.aegisBadgeColor : 'perk');
      }
      if (changes.aegisTileGlow) {
        contentState.aegisTileGlow = resolveTileGlow(changes.aegisTileGlow.newValue);
        setTileGlow(contentState.aegisTileGlow);
      }
      if (changes.aegisGradeColors || changes.aegisBadgeColor || changes.aegisTileGlow) {
        if (changes.aegisGradeColors) contentState.gradePalette = changes.aegisGradeColors.newValue;
        contentState.gradeSettings = normalizeGradeSettings(contentState.storedGradeSettings, contentState.gradePalette);
        setGradeColors(contentState.gradeSettings);
        if (!contentState.paletteFrame) contentState.paletteFrame = requestAnimationFrame(() => {
          contentState.paletteFrame = 0;
          applyGradeColors(document.body);
          if (!IS_WINNOWER_HOST) document.querySelectorAll<HTMLElement>('.aegis-badge').forEach(badge => {
            const halves = badge.querySelectorAll('.aegis-split-half');
            const grade = halves.length ? Array.from(halves, half => half.textContent || '').join('|') : badge.textContent || '';
            if (badge.parentElement) applyGradeGlow(badge.parentElement, grade);
          });
        });
      }
      if (changes.aegisGradeSettings) {
        contentState.storedGradeSettings = changes.aegisGradeSettings.newValue;
        contentState.gradeSettings = normalizeGradeSettings(contentState.storedGradeSettings, contentState.gradePalette);
        customGradeCache.clear();
        setGradeColors(contentState.gradeSettings);
        callbacks.onHideTooltip();
        changed = true;
      }
      let evaluationLocaleRefreshNeeded = false;
      let forceEvaluationLocaleRefresh = false;
      if (changes.aegisLanguage) {
        resetRequestedNames();
        initLanguage(changes.aegisLanguage.newValue);
        callbacks.onRebuildLanguageUi();
        evaluationLocaleRefreshNeeded = true;
        changed = true;
      }
      if (changes.wishlistData) {
        contentState.wishlistDb = changes.wishlistData.newValue || {};
        callbacks.onUpdateWishlistHashes();
        changed = true;
      }
      if (changes.enhancedToNormal) {
        contentState.enhancedToNormalMap = changes.enhancedToNormal.newValue || {};
        changed = true;
      }
      if (changes.scoringSource) {
        contentState.scoringSource = changes.scoringSource.newValue || 'aegis';
        changed = true;
      }
      if (changes.aegisLayoutSide) {
        contentState.aegisLayoutSide = changes.aegisLayoutSide.newValue || 'side';
        changed = true;
      }
      if (changes.aegisPerkOrder) {
        contentState.aegisPerkOrder = changes.aegisPerkOrder.newValue || 'sheet';
        changed = true;
      }
      if (changes.aegisDbMode) {
        contentState.aegisDbMode = changes.aegisDbMode.newValue || 'both';
        changed = true;
      }
      if (changes.aegisShoppingDb) {
        contentState.aegisShoppingDb = changes.aegisShoppingDb.newValue || null;
        evaluationLocaleRefreshNeeded = true;
        changed = true;
      }
      if (changes.aegisShoppingDbPvE) {
        contentState.aegisShoppingDbPvE = changes.aegisShoppingDbPvE.newValue || null;
        evaluationLocaleRefreshNeeded = true;
        changed = true;
      }
      if (changes.aegisShoppingDbPvP) {
        contentState.aegisShoppingDbPvP = changes.aegisShoppingDbPvP.newValue || null;
        evaluationLocaleRefreshNeeded = true;
        changed = true;
      }
      if (changes.aegisSheetDbPvE) {
        contentState.aegisSheetDbPvE = changes.aegisSheetDbPvE.newValue || null;
        clearSuperiorsCache();
        evaluationLocaleRefreshNeeded = true;
        forceEvaluationLocaleRefresh = true;
        changed = true;
      }
      if (changes.aegisSheetDbPvP) {
        contentState.aegisSheetDbPvP = changes.aegisSheetDbPvP.newValue || null;
        clearSuperiorsCache();
        evaluationLocaleRefreshNeeded = true;
        forceEvaluationLocaleRefresh = true;
        changed = true;
      }
      if (changes.aegisMode || changes.scoringSource) {
        if (changes.aegisMode) contentState.savedAegisMode = changes.aegisMode.newValue || 'pve';
        contentState.aegisMode = resolveActivityMode(contentState.scoringSource, contentState.savedAegisMode);
        const activeShopping = contentState.aegisMode === 'pvp'
          ? (contentState.aegisShoppingDbPvP || contentState.aegisShoppingDbPvE)
          : (contentState.aegisShoppingDbPvE || contentState.aegisShoppingDbPvP);
        if (activeShopping) {
          contentState.aegisShoppingDb = activeShopping;
        }
        const activeDb = contentState.aegisMode === 'pvp'
          ? (contentState.aegisSheetDbPvP || contentState.aegisSheetDbPvE)
          : (contentState.aegisSheetDbPvE || contentState.aegisSheetDbPvP);
        if (activeDb && contentState.aegisMode !== 'both') {
          contentState.aegisSheetDb = activeDb;
        }
        applyTooltipWidthStyles();
        callbacks.onUpdateExplorerTitles();
        changed = true;
      }
      if (changes.aegisBadgeActivityMode) {
        const val = changes.aegisBadgeActivityMode.newValue;
        contentState.aegisBadgeActivityMode = (val === 'pve' || val === 'pvp') ? val : 'follow';
        presentationChanged = true;
        if (callbacks.hasActiveFilter()) callbacks.onEvaluateFiltering();
      }
      if (changes.aegisTwoTier) {
        contentState.aegisTwoTier = changes.aegisTwoTier.newValue || false;
        setBadgeColor(contentState.aegisTwoTier ? contentState.aegisBadgeColor : 'perk');
        setTileGlow(contentState.aegisTileGlow);
        changed = true;
      }
      if (changes.aegisBadgePosition) {
        contentState.aegisBadgePosition = changes.aegisBadgePosition.newValue || 'bottom-left';
        presentationChanged = true;
      }
      if (changes.aegisBadgeStyle) {
        const val = changes.aegisBadgeStyle.newValue;
        contentState.aegisBadgeStyle = (val === 'pill' || val === 'notch' || val === 'footer') ? val : 'classic';
        presentationChanged = true;
      }
      if (changes.aegisUpgradeStyle) {
        const val = changes.aegisUpgradeStyle.newValue;
        contentState.aegisUpgradeStyle = (val === 'triangle' || val === 'chevron' || val === 'none') ? val : 'circle';
        presentationChanged = true;
      }
      if (changes.aegisBadgeScale) {
        contentState.aegisBadgeScale = typeof changes.aegisBadgeScale.newValue === 'number' ? changes.aegisBadgeScale.newValue : 100;
        document.documentElement.style.setProperty('--aegis-badge-scale', (contentState.aegisBadgeScale / 100).toString());
      }
      if (changes.aegisBadgeSize) {
        document.documentElement.style.setProperty('--aegis-badge-size', String(normalizeBadgeSize(changes.aegisBadgeSize.newValue) / 100));
      }
      if (changes.aegisBadgeVisibility) {
        contentState.aegisBadgeVisibility = normalizeBadgeVisibility(changes.aegisBadgeVisibility.newValue);
        presentationChanged = true;
      }
      if (changes.aegisFadeHover) {
        contentState.aegisFadeHover = changes.aegisFadeHover.newValue === true;
        presentationChanged = true;
      }
      if (changes.aegisGradeDisplayMode) {
        contentState.aegisGradeDisplayMode = changes.aegisGradeDisplayMode.newValue || 'equipped';
        document.documentElement.style.setProperty('--aegis-split-footer-height', contentState.aegisGradeDisplayMode === 'dual' ? '25px' : '16px');
        changed = true;
      }
      if (changes.aegisCompactPerksMatrix) {
        contentState.aegisCompactPerksMatrix = changes.aegisCompactPerksMatrix.newValue === true;
      }
      if (changes.aegisPopupSummaryMode) {
        contentState.aegisPopupSummaryMode = changes.aegisPopupSummaryMode.newValue || 'full';
        changed = true;
      }
      if (changes.aegisArmoryEnabled) {
        contentState.aegisArmoryEnabled = changes.aegisArmoryEnabled.newValue !== false;
        if (!contentState.aegisArmoryEnabled) {
          callbacks.onRemoveArmory();
        } else {
          changed = true;
        }
      }
      if (changes.aegisAutoMaxHeight) {
        contentState.aegisAutoMaxHeight = changes.aegisAutoMaxHeight.newValue !== false;
      }
      if (changes.aegisTooltipWidthMode) {
        contentState.aegisTooltipWidthMode = changes.aegisTooltipWidthMode.newValue || 'fixed';
        applyTooltipWidthStyles();
      }
      if (changes.aegisTooltipWidth) {
        contentState.aegisTooltipWidth = typeof changes.aegisTooltipWidth.newValue === 'number' ? changes.aegisTooltipWidth.newValue : 280;
        applyTooltipWidthStyles();
      }
      if (changes.aegisHoverEnabled) {
        contentState.aegisHoverEnabled = changes.aegisHoverEnabled.newValue !== false;
        if (!contentState.aegisHoverEnabled) {
          callbacks.onClearHoverTimer();
          contentState.hoveredElement = null;
          callbacks.onHideTooltip();
        }
      }
      if (changes.aegisArmorSource) {
        contentState.aegisArmorSource = changes.aegisArmorSource.newValue || 'lowco';
        changed = true;
      }
      if (changes.lightggData) {
        contentState.lightggDb = changes.lightggData.newValue || {};
        changed = true;
      }
      if (changes.aegisSheetDb) {
        contentState.aegisSheetDb = changes.aegisSheetDb.newValue || null;
        clearSuperiorsCache();
        if (clearLegacyDefaultChaseFilters()) {
          chrome.storage.local.set({ aegisChaseList: contentState.chaseList });
        }
        evaluationLocaleRefreshNeeded = true;
        forceEvaluationLocaleRefresh = true;
        changed = true;
      }
      if (changes.perkRegistry) {
        inventoryEvaluations.clear();
        callbacks.onUpdateRegistries(changes.perkRegistry.newValue || {});
        // NOTE: do NOT set changed=true here. The perk registry updates
        // constantly while scanning, and reprocessing all elements on every
        // registry write creates an expensive rescore feedback loop.
        // Registry changes only affect perk names/icons, not grades.
      }
      if (changes.aegisCompletedWeapons) {
        contentState.completedWeapons = changes.aegisCompletedWeapons.newValue || {};
        callbacks.onRenderResults();
      }
      if (changes.aegisChaseList) {
        contentState.chaseList = changes.aegisChaseList.newValue || {};
        callbacks.onRenderResults();
      }
      if (changed) {
        callbacks.onReprocessAll();
      } else if (presentationChanged) {
        callbacks.onScheduleBadgePresentation();
      }
      if (evaluationLocaleRefreshNeeded) {
        void refreshEvaluationLocale(forceEvaluationLocaleRefresh, true, callbacks.onReprocessAll)
          .then(() => callbacks.onRenderResults());
      }
    }
  });
}
