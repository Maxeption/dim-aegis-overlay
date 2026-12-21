import { gradeValue as getGradeValue } from '../grading';
import { applyGradeColors } from '../grade-colors';
import { measurePerkCardWidth } from '../card-width';
import { safeSetInnerHTML } from '../dom-utils';
import { getLocalizedSource, getOriginalEvaluationText } from '../evaluation-i18n';
import { getLocalizedPerkName, getLocalizedStatName, getPerkIcon } from '../hash-translator';
import { getLocalizedArchetypeLabel, getLocalizedCategory, t } from '../i18n';
import { renderLocalizedName } from '../localized-display';
import { extractRecommendedMasterwork, formatFormattedNotes, hideTooltip, renderShoppingBannerHtml, renderViabilityMatrix } from '../tooltip';
import { AegisArmorSet, AegisSheetWeapon, DualSheetInfo, ScoringResult, SheetPerksGroup, TooltipPerk } from '../types';
import { getGradeLetterFromDisplay } from './grade-format';
import { boundPopupTitles, contentState } from './state';
import { findSuperiors, findWeaponCategory } from './weapon-lookup';

/**
 * Helper function to render a weapon details section (perks, MW, superiors, analysis)
 */
export function renderWeaponDetailsContent(
  sheetW: AegisSheetWeapon,
  sPerks?: SheetPerksGroup,
  mode?: 'pve' | 'pvp',
  equippedMasterwork?: string,
  hasDualData?: boolean
): string {
  const db = mode === 'pvp' ? contentState.aegisSheetDbPvP : contentState.aegisSheetDbPvE;
  const targetDb = db || contentState.aegisSheetDb;
  const categoryTab = findWeaponCategory(sheetW.name, undefined, targetDb);
  const superiors = findSuperiors(categoryTab, sheetW.energy, sheetW.frame, targetDb, {
    sheetDb: contentState.aegisSheetDb,
    sheetDbPvE: contentState.aegisSheetDbPvE,
    sheetDbPvP: contentState.aegisSheetDbPvP,
  });

  const renderCategoryRow = (item: { label: string; type: 'barrel' | 'mag' | 'perk1' | 'perk2' | 'origin'; rawVal?: string }) => {
    if (!item.rawVal) return '';
    let chipsHtml = '';
    if (sPerks) {
      let perksToRender: TooltipPerk[] = [];
      if (contentState.aegisPerkOrder === 'owned' || !sPerks.all) {
        const matched = sPerks.matched.filter(p => p.type === item.type);
        const missing = sPerks.missing.filter(p => p.type === item.type);
        perksToRender = [...matched, ...missing];
      } else {
        perksToRender = sPerks.all.filter(p => p.type === item.type);
      }

      for (const perk of perksToRender) {
        const isMissing = perk.status === 'missing' || !perk.matched;
        const statusClass = isMissing ? 'aegis-chip-missing' : (perk.status === 'active' ? 'aegis-chip-active' : 'aegis-chip-selectable');
        const key = perk.hash || perk.name;
        const displayName = getLocalizedPerkName(key, perk.name);
        const icon = getPerkIcon(key) || perk.icon;
        const iconHtml = icon ? `<img src="https://www.bungie.net${icon}" class="aegis-chip-icon" />` : '';
        const statusLabel = isMissing ? ` (${t('missing')})` : (perk.status === 'active' ? '' : ` (${t('selectable')})`);
        chipsHtml += `
          <span class="aegis-perk-chip ${statusClass}" title="${displayName}${statusLabel}">
            ${iconHtml}
            ${renderLocalizedName('perk', key, perk.name, 'aegis-chip-name')}
          </span>
        `;
      }
    }

    if (!chipsHtml) {
      const rawVal = item.rawVal;
      const cleanVal = rawVal.split(/[\/\n]/).map(s => s.trim()).filter(Boolean).map(name => renderLocalizedName('perk', name)).join(' / ');
      if (!cleanVal) return '';
      chipsHtml = `<span class="aegis-details-value-text">${cleanVal}</span>`;
    }

    return `
      <div class="aegis-details-row aegis-perk-row">
        <span class="aegis-details-label">${item.label}</span>
        <div class="aegis-details-value aegis-details-chips-container">
          ${chipsHtml}
        </div>
      </div>
    `;
  };

  let perksRowsHtml = '';
  if (contentState.aegisCompactPerksMatrix) {
    const leftRows = [
      renderCategoryRow({ label: t('barrel'), type: 'barrel', rawVal: sheetW.barrel }),
      renderCategoryRow({ label: t('magazine'), type: 'mag', rawVal: sheetW.mag })
    ].filter(Boolean).join('');

    const rightRows = [
      renderCategoryRow({ label: t('perk1'), type: 'perk1', rawVal: sheetW.perk1 }),
      renderCategoryRow({ label: t('perk2'), type: 'perk2', rawVal: sheetW.perk2 }),
      renderCategoryRow({ label: t('origin'), type: 'origin', rawVal: sheetW.origin })
    ].filter(Boolean).join('');

    if (leftRows || rightRows) {
      perksRowsHtml = `
        <div class="aegis-perks-matrix-2col">
          <div class="aegis-perks-matrix-col col-left">${leftRows}</div>
          <div class="aegis-perks-matrix-col col-right">${rightRows}</div>
        </div>
      `;
    }
  } else {
    perksRowsHtml = [
      renderCategoryRow({ label: t('barrel'), type: 'barrel', rawVal: sheetW.barrel }),
      renderCategoryRow({ label: t('magazine'), type: 'mag', rawVal: sheetW.mag }),
      renderCategoryRow({ label: t('perk1'), type: 'perk1', rawVal: sheetW.perk1 }),
      renderCategoryRow({ label: t('perk2'), type: 'perk2', rawVal: sheetW.perk2 }),
      renderCategoryRow({ label: t('origin'), type: 'origin', rawVal: sheetW.origin })
    ].filter(Boolean).join('');
  }

  // Extract recommended Masterworks
  const recMWs: string[] = [];
  const rawMW = sheetW.mw ? sheetW.mw.trim() : null;
  if (rawMW && rawMW !== '-') {
    const parts = rawMW.split(/[\/\n\\]/);
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) recMWs.push(trimmed);
    }
  }
  if (recMWs.length === 0) {
    const notesText = getOriginalEvaluationText(sheetW, 'notes')
      + ' '
      + getOriginalEvaluationText(sheetW, 'description');
    const foundMW = extractRecommendedMasterwork(notesText);
    if (foundMW) {
      const parts = foundMW.split(/[\/\n\\]/);
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed) recMWs.push(trimmed);
      }
    }
  }

  let mwHtml = '';
  if (recMWs.length > 0) {
    let mwChipsHtml = '';
    const eqMW = (equippedMasterwork || '').toLowerCase();

    for (const mw of recMWs) {
      const mwLower = mw.toLowerCase();
      const isMatch = eqMW && (
        mwLower === eqMW ||
        eqMW.startsWith(mwLower) ||
        mwLower.startsWith(eqMW)
      );

      const icon = isMatch ? '✓' : '☆';
      const stateClass = isMatch ? 'aegis-mw-matched' : 'aegis-mw-missing';
      const title = isMatch
        ? t('mwEquipped')
        : t('aegisRecommendsMw', { mw: getLocalizedStatName(mw) });

      mwChipsHtml += `
        <span class="aegis-mw-badge ${stateClass}" title="${title}">
          ${icon} ${renderLocalizedName('stat', mw)}
        </span>
      `;
    }

    mwHtml = `
      <div class="aegis-details-row aegis-perk-row">
        <span class="aegis-details-label">${t('masterwork')}</span>
        <div class="aegis-details-value aegis-mw-row-badges">
          ${mwChipsHtml}
        </div>
      </div>
    `;
  }

  // Check if superiors exist and format them
  let superiorsHtml = '';
  if (superiors.byEnergy || superiors.byFrame || superiors.byBoth) {
    const uniqueSups = new Map<string, { weapon: any; labels: string[] }>();
    const addUniqueSup = (label: string, supW: any) => {
      if (!supW) return;
      const key = supW.name.toLowerCase();
      if (uniqueSups.has(key)) {
        uniqueSups.get(key)!.labels.push(label);
      } else {
        uniqueSups.set(key, { weapon: supW, labels: [label] });
      }
    };

    if (sheetW.energy) addUniqueSup(sheetW.energy, superiors.byEnergy);
    if (sheetW.frame) addUniqueSup(sheetW.frame, superiors.byFrame);
    if (sheetW.energy && sheetW.frame) {
      addUniqueSup(`${sheetW.energy} ${sheetW.frame}`, superiors.byBoth);
    }

    let supRowsHtml = '';
    for (const item of uniqueSups.values()) {
      const isSelf = item.weapon.name.toLowerCase() === sheetW.name.toLowerCase();
      const selfClass = isSelf ? 'aegis-sup-self' : '';
      const labelsStr = item.labels.join(' / ');
      const localizedLabelsStr = getLocalizedArchetypeLabel(labelsStr);
      const localizedWeaponName = renderLocalizedName('weapon', item.weapon.name);

      const tierLetter = item.weapon.tier ? item.weapon.tier.charAt(0).toLowerCase() : '';
      const tierBadgeHtml = `<span class="aegis-mini-tier-badge aegis-badge-${tierLetter}">${item.weapon.tier}</span>`;
      const rankHtml = item.weapon.rank ? `<span class="aegis-sup-rank-num">#${item.weapon.rank}</span>` : '';
      const currentLabel = isSelf ? `<span class="aegis-current-badge">(${t('currentBadge')})</span>` : '';

      supRowsHtml += `
        <div class="aegis-details-row aegis-sup-row ${isSelf ? 'aegis-sup-row-self' : ''}">
          <div class="aegis-sup-info">
            <span class="aegis-sup-name ${selfClass}">${localizedWeaponName}${currentLabel}</span>
            <span class="aegis-sup-type-label" title="${localizedLabelsStr}">${localizedLabelsStr}</span>
          </div>
          <div class="aegis-sup-rank-group">
            ${tierBadgeHtml}
            ${rankHtml}
          </div>
        </div>
      `;
    }

    const currentWeaponKey = sheetW.name.toLowerCase();
    if (!uniqueSups.has(currentWeaponKey)) {
      const tierLetter = sheetW.tier ? sheetW.tier.charAt(0).toLowerCase() : '';
      const tierBadgeHtml = `<span class="aegis-mini-tier-badge aegis-badge-${tierLetter}">${sheetW.tier}</span>`;
      const rankHtml = sheetW.rank ? `<span class="aegis-sup-rank-num">#${sheetW.rank}</span>` : '';
      const localizedWeaponName = renderLocalizedName('weapon', sheetW.name);

      supRowsHtml += `
        <div class="aegis-details-row aegis-sup-row aegis-sup-row-self">
          <div class="aegis-sup-info">
            <span class="aegis-sup-name aegis-sup-self">${localizedWeaponName}<span class="aegis-current-badge">(${t('currentBadge')})</span></span>
            <span class="aegis-sup-type-label" title="${t('currentWeapon')}">${t('currentWeapon')}</span>
          </div>
          <div class="aegis-sup-rank-group">
            ${tierBadgeHtml}
            ${rankHtml}
          </div>
        </div>
      `;
    }

    if (supRowsHtml) {
      superiorsHtml = `
        <div class="aegis-details-divider"></div>
        <div class="aegis-details-header aegis-details-header-spaced">${t('bestInCategory', { category: getLocalizedCategory(categoryTab) || t('category') })}</div>
        <div class="aegis-details-body">
          ${supRowsHtml}
        </div>
      `;
    }
  }

  let topRowHtml = '';
  let postPerksHtml = '';
  if (sheetW.exoticViability || sheetW.notes || sheetW.description || (!hasDualData && sheetW.tier)) {
    const matrixHtml = sheetW.exoticViability ? renderViabilityMatrix(sheetW.exoticViability, mode === 'pvp' ? 'pvp' : 'pve') : '';
    const tagsBadge = sheetW.exoticViability?.tags
      ? `<span class="aegis-details-exotic-tag">${sheetW.exoticViability.tags.toUpperCase()}</span>`
      : '';
    const tierBadgeLetter = sheetW.tier ? sheetW.tier.charAt(0).toLowerCase() : '';
    const showTierInside = !hasDualData && sheetW.tier;
    const tierBadgeHtml = showTierInside
      ? `<span class="aegis-tooltip-sheet-badge aegis-tier-${tierBadgeLetter}">${t('weaponTier', { tier: sheetW.tier })}</span>`
      : '';

    let analysisBlock = '';
    if (sheetW.notes) {
      analysisBlock = `
        <div class="aegis-flat-section">
          <div class="aegis-flat-section-title aegis-title-gold">${t('strategicAnalysis')}</div>
          <div class="aegis-flat-section-body">${formatFormattedNotes(sheetW.notes)}</div>
        </div>
      `;
    }

    let mechanicsBlock = '';
    if (sheetW.description) {
      mechanicsBlock = `
        <div class="aegis-flat-section">
          <div class="aegis-flat-section-title aegis-title-cyan">${t('exoticMechanics')}</div>
          <div class="aegis-flat-section-body">${formatFormattedNotes(sheetW.description)}</div>
        </div>
      `;
    }

    topRowHtml = (tierBadgeHtml || tagsBadge) ? `
      <div class="aegis-details-top-row">
        ${tierBadgeHtml}
        ${tagsBadge}
      </div>
    ` : '';

    postPerksHtml = `
      ${matrixHtml}
      ${analysisBlock}
      ${mechanicsBlock}
    `;
  }

  return `
    <div class="aegis-details-body aegis-perks-body ${superiorsHtml ? 'aegis-details-body-spaced' : 'aegis-details-body-flush'}">
      ${topRowHtml}
      <div class="aegis-perks-list">
        ${perksRowsHtml}
        ${mwHtml}
      </div>
      ${postPerksHtml}
    </div>
    ${superiorsHtml}
  `;
}

export function renderDualModeDetailsCardHtml(
  dualInfo: DualSheetInfo,
  equippedMasterwork?: string
): string {
  const {
    sheetWeaponPvE,
    sheetWeaponPvP,
    sheetPerksPvE,
    sheetPerksPvP,
    shoppingItemPvE,
    shoppingAltPvE,
    shoppingItemPvP,
    shoppingAltPvP,
  } = dualInfo;

  const pveBanner = renderShoppingBannerHtml(shoppingItemPvE, shoppingAltPvE, 'Aegis');
  const pvpBanner = renderShoppingBannerHtml(shoppingItemPvP, shoppingAltPvP, 'Finnald');

  let pveColHtml = '';
  let pvpColHtml = '';

  if (sheetWeaponPvE) {
    const tierLetter = sheetWeaponPvE.tier ? sheetWeaponPvE.tier.charAt(0).toLowerCase() : '';
    pveColHtml = `
      <div class="aegis-popup-dual-col aegis-col-pve">
        <div class="aegis-popup-col-header">
          <span class="aegis-popup-col-title">${t('modePve')}</span>
          ${sheetWeaponPvE.tier ? `<span class="aegis-tooltip-sheet-badge aegis-tier-${tierLetter}">${t('weaponTier', { tier: sheetWeaponPvE.tier })}</span>` : ''}
        </div>
        ${pveBanner}
        ${renderWeaponDetailsContent(sheetWeaponPvE, sheetPerksPvE || undefined, 'pve', equippedMasterwork, true)}
      </div>
    `;
  }

  if (sheetWeaponPvP) {
    const tierLetter = sheetWeaponPvP.tier ? sheetWeaponPvP.tier.charAt(0).toLowerCase() : '';
    pvpColHtml = `
      <div class="aegis-popup-dual-col aegis-col-pvp">
        <div class="aegis-popup-col-header">
          <span class="aegis-popup-col-title">${t('modePvp')}</span>
          ${sheetWeaponPvP.tier ? `<span class="aegis-tooltip-sheet-badge aegis-tier-${tierLetter}">${t('weaponTier', { tier: sheetWeaponPvP.tier })}</span>` : ''}
        </div>
        ${pvpBanner}
        ${renderWeaponDetailsContent(sheetWeaponPvP, sheetPerksPvP || undefined, 'pvp', equippedMasterwork, true)}
      </div>
    `;
  }

  return `
    <div class="aegis-details-header aegis-details-header-flex">
      <span>${t('dualModeRecommendations', { mode: t('modeBoth') })}</span>
      ${(sheetWeaponPvE?.source || sheetWeaponPvP?.source) ? `<span class="aegis-details-source-badge">${t('source')}: ${sheetWeaponPvE?.source || sheetWeaponPvP?.source}</span>` : ''}
    </div>
    <div class="aegis-popup-dual-grid">
      ${pveColHtml}
      ${pvpColHtml}
    </div>
  `;
}

export function renderSingleModeDetailsCardHtml(
  sheetWeapon: AegisSheetWeapon,
  sheetPerks?: SheetPerksGroup,
  equippedMasterwork?: string
): string {
  const cardHeaderTitle = sheetWeapon.exoticViability
    ? (contentState.aegisMode === 'pvp' ? t('finnaldExoticAnalysis') : t('aegisExoticAnalysis'))
    : (contentState.aegisMode === 'pvp' ? t('finnaldRecommendedPerks') : t('aegisRecommendedPerks'));

  return `
    <div class="aegis-details-header aegis-details-header-flex">
      <span>${cardHeaderTitle}</span>
      ${sheetWeapon.source ? `<span class="aegis-details-source-badge">${t('source')}: ${getLocalizedSource(sheetWeapon)}</span>` : ''}
    </div>
    ${renderWeaponDetailsContent(sheetWeapon, sheetPerks, contentState.aegisMode === 'pvp' ? 'pvp' : 'pve', equippedMasterwork, false)}
  `;
}

interface SidePanelPositionOptions {
  panelWidth: number;
  isSheet?: boolean;
  setMinWidthAndVar: boolean;
  checkInsertParent: boolean;
}

function clearSidePanelStyles(detailsCard: HTMLElement) {
  detailsCard.classList.remove('aegis-side-panel');
  detailsCard.style.removeProperty('position');
  detailsCard.style.removeProperty('top');
  detailsCard.style.removeProperty('left');
  detailsCard.style.removeProperty('right');
  detailsCard.style.removeProperty('max-height');
  detailsCard.style.removeProperty('overflow-y');
  detailsCard.style.removeProperty('overflow-x');
}

function positionSidePanelCard(
  detailsCard: HTMLElement,
  popupContainer: HTMLElement,
  insertTarget: Element,
  opts: SidePanelPositionOptions
) {
  const rect = popupContainer.getBoundingClientRect();
  const spaceLeft = rect.left;
  const spaceRight = window.innerWidth - rect.right;
  const panelWidth = opts.panelWidth;
  const panelMargin = panelWidth + 12;
  const requiredSpace = panelWidth + 10;
  const availableHeight = Math.max(200, window.innerHeight - rect.top - 16);
  const isSheet = !!opts.isSheet;

  const insertInline = () => {
    clearSidePanelStyles(detailsCard);
    if (opts.checkInsertParent) {
      if (insertTarget.parentElement) {
        insertTarget.after(detailsCard);
      } else {
        popupContainer.appendChild(detailsCard);
      }
    } else {
      insertTarget.after(detailsCard);
    }
  };

  if (contentState.aegisLayoutSide === 'side' && window.innerWidth >= 1000 && (isSheet || spaceLeft >= requiredSpace || spaceRight >= requiredSpace)) {
    detailsCard.classList.add('aegis-side-panel');
    popupContainer.appendChild(detailsCard);

    detailsCard.style.setProperty('position', 'absolute', 'important');
    detailsCard.style.setProperty('top', '0px', 'important');
    detailsCard.style.setProperty('width', `${panelWidth}px`, 'important');
    if (opts.setMinWidthAndVar) {
      detailsCard.style.setProperty('min-width', `${panelWidth}px`, 'important');
    }
    detailsCard.style.setProperty('max-height', `${availableHeight}px`, 'important');
    detailsCard.style.setProperty('overflow-y', 'auto', 'important');
    detailsCard.style.setProperty('overflow-x', 'hidden', 'important');
    detailsCard.style.setProperty('z-index', '1000', 'important');
    detailsCard.style.setProperty('pointer-events', 'auto', 'important');
    detailsCard.style.setProperty('user-select', 'text', 'important');
    if (opts.setMinWidthAndVar) {
      detailsCard.style.setProperty('--aegis-side-panel-width', `${panelWidth}px`);
    }

    if (isSheet || (spaceLeft >= spaceRight && spaceLeft >= requiredSpace)) {
      detailsCard.style.setProperty('left', `-${panelMargin}px`, 'important');
      detailsCard.style.setProperty('right', 'auto', 'important');
    } else if (spaceRight >= requiredSpace) {
      detailsCard.style.setProperty('left', 'auto', 'important');
      detailsCard.style.setProperty('right', `-${panelMargin}px`, 'important');
    } else {
      insertInline();
    }
  } else {
    insertInline();
  }
}

/**
 * Injects a detailed grade summary block into the DIM item popup header.
 */
export function injectPopupSummary(
  popupContainer: HTMLElement,
  result: ScoringResult,
  scoringSource: string,
  sheetWeapon?: AegisSheetWeapon,
  sheetPerks?: SheetPerksGroup,
  sheetArmor?: AegisArmorSet | null,
  equippedMasterwork?: string,
  dualInfo?: DualSheetInfo
) {
  const titleEl = (popupContainer.querySelector('h1, h2, [class*="title" i], [class*="header" i], [class*="name" i]')
    || popupContainer.parentElement?.querySelector('h1, h2, [class*="title" i], [class*="header" i], [class*="name" i]')
    || popupContainer.firstElementChild) as HTMLElement | null;

  if (titleEl && !boundPopupTitles.has(titleEl)) {
    boundPopupTitles.add(titleEl);
    titleEl.addEventListener('click', () => {
      hideTooltip();
      document.querySelectorAll('.aegis-side-panel').forEach((el) => el.remove());
      document.querySelectorAll('.aegis-popup-details-card').forEach((el) => el.remove());
    });
  }

  // Cancel any pending details card injection timeouts
  if (contentState.activeDetailsTimeout) {
    clearTimeout(contentState.activeDetailsTimeout);
    contentState.activeDetailsTimeout = null;
  }

  // Clean up any previously injected details card
  popupContainer.querySelectorAll('[data-aegis-details="true"]').forEach((el) => el.remove());

  popupContainer.querySelectorAll('.aegis-title-badge').forEach((el) => el.remove());

  let summaryEl = popupContainer.querySelector('.aegis-popup-summary') as HTMLDivElement | null;
  if (!result.grade || contentState.aegisPopupSummaryMode === 'hidden' || contentState.aegisPopupSummaryMode === 'badge') {
    if (summaryEl) {
      summaryEl.remove();
      summaryEl = null;
    }
    if (!result.grade) return;
  }

  if (contentState.aegisPopupSummaryMode === 'full' && titleEl) {
    if (!summaryEl) {
      summaryEl = document.createElement('div');
      summaryEl.className = 'aegis-popup-summary';
      titleEl.insertAdjacentElement('afterend', summaryEl);
    }
  }

  if (sheetArmor) {
    const val2 = getGradeValue(sheetArmor.piece2Rating);
    const val4 = getGradeValue(sheetArmor.piece4Rating);
    const betterRating = val2 >= val4 ? sheetArmor.piece2Rating : sheetArmor.piece4Rating;
    let baseGradeLetter = betterRating.toLowerCase().trim();
    if (baseGradeLetter.endsWith('+') || baseGradeLetter.endsWith('-')) {
      baseGradeLetter = baseGradeLetter.slice(0, -1);
    }
    const gradeClass = `aegis-badge-${baseGradeLetter}`;
    const wideClass = 'aegis-popup-grade-badge-wide';

    if (contentState.aegisPopupSummaryMode === 'badge') {
      if (titleEl) {
        const titleBadge = document.createElement('span');
        titleBadge.className = `aegis-title-badge ${gradeClass}`;
        titleBadge.textContent = result.grade;
        titleEl.appendChild(titleBadge);
        applyGradeColors(titleBadge);
      }
    } else if (summaryEl) {
      safeSetInnerHTML(
        summaryEl,
        `
        <div class="aegis-popup-summary-content">
          <div class="aegis-popup-row">
            <span class="aegis-popup-grade-badge ${gradeClass} ${wideClass}">${result.grade}</span>
            <span class="aegis-popup-label">Armor Set Bonus Ratings</span>
          </div>
        </div>
      `
      );
    }

    // Inject armor detail card as a side panel next to DIM details modal
    const insertArmorCard = () => {
      if (!popupContainer.isConnected) return;
      if (popupContainer.querySelector('[data-aegis-details="true"]')) return;

      const insertTarget = popupContainer.querySelector(
        '[class*="sockets" i], [class*="Sockets" i], [class*="item-details" i], [class*="ItemDetails" i], [class*="main-content" i], [class*="body" i], [class*="content" i]'
      ) || summaryEl || titleEl;

      if (insertTarget) {
        const detailsCard = document.createElement('div');
        detailsCard.className = 'aegis-popup-details-card';
        detailsCard.setAttribute('data-aegis-details', 'true');

        const stopDismiss = (e: Event) => {
          e.stopPropagation();
        };
        detailsCard.addEventListener('pointerdown', stopDismiss);
        detailsCard.addEventListener('mousedown', stopDismiss);
        detailsCard.addEventListener('mouseup', stopDismiss);
        detailsCard.addEventListener('click', stopDismiss);
        detailsCard.addEventListener('touchstart', stopDismiss);
        detailsCard.addEventListener('touchend', stopDismiss);

        safeSetInnerHTML(
          detailsCard,
          `
          <div class="aegis-details-header aegis-details-header-flex">
            <span>${t('lowcoArmorBonus')}</span>
            ${sheetArmor.source ? `<span class="aegis-details-source-badge">${t('source')}: ${sheetArmor.source}</span>` : ''}
          </div>
          
          <div class="aegis-details-body aegis-details-body-flush">
            <div class="aegis-armor-bonus-block">
              <div class="aegis-armor-bonus-header">
                <span class="aegis-armor-bonus-title">${t('piece2')}: <strong class="aegis-armor-bonus-name-2p">${sheetArmor.piece2Name}</strong></span>
                <span class="aegis-popup-grade-badge aegis-popup-grade-badge-compact aegis-badge-${sheetArmor.piece2Rating.toLowerCase().replace(/[^a-z0-9]/g, '')}">${sheetArmor.piece2Rating}</span>
              </div>
              <div class="aegis-armor-bonus-desc">${formatFormattedNotes(sheetArmor.piece2Desc)}</div>
              ${sheetArmor.piece2Numbers ? `
                <div class="aegis-armor-stats-note">
                  <strong class="aegis-armor-stats-label">${t('inDepthStats')}:</strong>
                  ${formatFormattedNotes(sheetArmor.piece2Numbers)}
                </div>
              ` : ''}
            </div>

            <div class="aegis-armor-bonus-block">
              <div class="aegis-armor-bonus-header">
                <span class="aegis-armor-bonus-title">${t('piece4')}: <strong class="aegis-armor-bonus-name-4p">${sheetArmor.piece4Name}</strong></span>
                <span class="aegis-popup-grade-badge aegis-popup-grade-badge-compact aegis-badge-${sheetArmor.piece4Rating.toLowerCase().replace(/[^a-z0-9]/g, '')}">${sheetArmor.piece4Rating}</span>
              </div>
              <div class="aegis-armor-bonus-desc">${formatFormattedNotes(sheetArmor.piece4Desc)}</div>
              ${sheetArmor.piece4Numbers ? `
                <div class="aegis-armor-stats-note">
                  <strong class="aegis-armor-stats-label">${t('inDepthStats')}:</strong>
                  ${formatFormattedNotes(sheetArmor.piece4Numbers)}
                </div>
              ` : ''}
            </div>
          </div>

          <div class="aegis-popup-meta-divider"></div>

          <div class="aegis-popup-meta-content">
            <div class="aegis-popup-row">
              <span class="aegis-popup-meta-badge aegis-tier-source">${sheetArmor.sourceType}</span>
              <span class="aegis-popup-meta-rank">${t('source')}: ${sheetArmor.source}</span>
            </div>
          </div>
        `
        );

        const attachArmorCard = () => {
          if (!popupContainer.isConnected) return;
          detailsCard.classList.toggle('aegis-auto-width', contentState.aegisTooltipWidthMode === 'auto');
          detailsCard.style.removeProperty('width');
          detailsCard.style.removeProperty('min-width');
          const isSheet = popupContainer.matches('[class*="Sheet"], [class*="sheet"]');
          const panelWidth = (contentState.aegisTooltipWidthMode === 'fixed' && contentState.aegisTooltipWidth) ? contentState.aegisTooltipWidth : 320;
          positionSidePanelCard(detailsCard, popupContainer, insertTarget, {
            panelWidth,
            isSheet,
            setMinWidthAndVar: false,
            checkInsertParent: false,
          });
        };

        attachArmorCard();
        setTimeout(attachArmorCard, 100);
        setTimeout(attachArmorCard, 250);
      }
    };

    insertArmorCard();
    setTimeout(insertArmorCard, 100);
    setTimeout(insertArmorCard, 250);
    return;
  }

  const isLightGG = scoringSource === 'lightgg';

  let notesHtml = '';
  let showNotes = result.notes;
  if (sheetWeapon && showNotes === sheetWeapon.notes) {
    showNotes = '';
  }
  if (result.wishlistNotes) {
    showNotes = result.wishlistNotes;
  }

  if (showNotes) {
    const titleLabel = isLightGG && !result.wishlistNotes ? 'Information' : 'Wishlist Notes';
    notesHtml = `<div class="aegis-popup-notes-text"><strong>${titleLabel}:</strong> ${showNotes}</div>`;
  }

  let upgradeAdviceHtml = '';
  if (result.upgradeAdvice) {
    upgradeAdviceHtml = `
      <div class="aegis-popup-upgrade-banner">
        ${result.upgradeAdvice}
      </div>
    `;
  }

  const gradeStr = result.grade || '';
  const isSplit = gradeStr.includes('|');
  const baseGradeLetter = result.grade.charAt(0).toLowerCase();
  const gradeClass = `aegis-grade-${baseGradeLetter}`;

  if (contentState.aegisPopupSummaryMode === 'badge') {
    const titleBadge = document.createElement('span');
    titleBadge.className = 'aegis-title-badge';
    if (dualInfo && isSplit) {
      const [pveStr, pvpStr] = gradeStr.split('|').map(s => s.trim());
      const pveLetter = getGradeLetterFromDisplay(pveStr);
      const pvpLetter = getGradeLetterFromDisplay(pvpStr);
      titleBadge.classList.add('aegis-badge-split');
      safeSetInnerHTML(
        titleBadge,
        `<span class="aegis-split-half aegis-split-left aegis-badge-${pveLetter}">${pveStr}</span><span class="aegis-split-half aegis-split-right aegis-badge-${pvpLetter}">${pvpStr}</span>`
      );
    } else {
      const isTwoTier = gradeStr.length > 2 || (gradeStr.length === 2 && !gradeStr.endsWith('+') && !gradeStr.endsWith('-'));
      const popupBaseGradeLetter = isTwoTier
        ? gradeStr.substring(1).charAt(0).toLowerCase()
        : baseGradeLetter;
      titleBadge.classList.add(`aegis-badge-${popupBaseGradeLetter}`);
      titleBadge.textContent = result.grade;
      applyGradeColors(titleBadge);
    }
    if (titleEl) {
      titleEl.appendChild(titleBadge);
    }
  } else if (summaryEl) {
    if (dualInfo && isSplit) {
      const [pveStr, pvpStr] = gradeStr.split('|').map(s => s.trim());
      const pveLetter = getGradeLetterFromDisplay(pveStr);
      const pvpLetter = getGradeLetterFromDisplay(pvpStr);
      const splitBadgeHtml = `<span class="aegis-popup-grade-badge aegis-badge-split"><span class="aegis-split-half aegis-split-left aegis-badge-${pveLetter}">${pveStr}</span><span class="aegis-split-half aegis-split-right aegis-badge-${pvpLetter}">${pvpStr}</span></span>`;

      safeSetInnerHTML(
        summaryEl,
        `
        <div class="aegis-popup-summary-content">
          <div class="aegis-popup-row aegis-popup-row-between">
            <div class="aegis-popup-row-group">
              ${splitBadgeHtml}
              <span class="aegis-popup-label">${t('modeBoth')}</span>
            </div>
          </div>
          ${upgradeAdviceHtml}
          ${notesHtml}
        </div>
      `
      );
    } else {
      const isTwoTier = gradeStr.length > 2 || (gradeStr.length === 2 && !gradeStr.endsWith('+') && !gradeStr.endsWith('-'));
      const popupBaseGradeLetter = isTwoTier
        ? gradeStr.substring(1).charAt(0).toLowerCase()
        : baseGradeLetter;
      const wideClass = isTwoTier ? 'aegis-popup-grade-badge-wide' : '';

      const matchLabel = isLightGG
        ? 'Light.gg Roll Appraisal'
        : `Wishlist Match: <strong class="${gradeClass}">${result.matchPercentage}%</strong>`;

      let sheetMetaHtml = '';
      if (sheetWeapon) {
        const tierLetter = sheetWeapon.tier ? sheetWeapon.tier.charAt(0).toLowerCase() : '';
        const tierClass = `aegis-tier-${tierLetter}`;
        const rankLabel = sheetWeapon.rank ? `Rank #${sheetWeapon.rank} in Category` : '';

        sheetMetaHtml = `
          <div class="aegis-popup-meta-divider"></div>
          <div class="aegis-popup-meta-content">
            <div class="aegis-popup-row">
              <span class="aegis-popup-meta-badge ${tierClass}">${t('weaponTier', { tier: sheetWeapon.tier })}</span>
              ${rankLabel ? `<span class="aegis-popup-meta-rank">${t('rankInCategory', { rank: sheetWeapon.rank })}</span>` : ''}
            </div>
            ${sheetWeapon.notes ? `<div class="aegis-popup-notes-text aegis-meta-notes"><strong>${t('aegisMeta')}:</strong> ${sheetWeapon.notes}</div>` : ''}
          </div>
        `;
      }

      safeSetInnerHTML(
        summaryEl,
        `
        <div class="aegis-popup-summary-content">
          <div class="aegis-popup-row">
            <span class="aegis-popup-grade-badge aegis-badge-${popupBaseGradeLetter} ${wideClass}">${result.grade}</span>
            <span class="aegis-popup-label">${matchLabel}</span>
          </div>
          ${upgradeAdviceHtml}
          ${notesHtml}
        </div>
        ${sheetMetaHtml}
      `
      );
    }
  }

  // If we have sheet data, inject detailed overview card
  const hasDualData = dualInfo && (dualInfo.sheetWeaponPvE || dualInfo.sheetWeaponPvP);
  const hasSingleData = sheetWeapon;

  if (hasDualData || hasSingleData) {
    const perksBtn = popupContainer.querySelector('button[title*="perks" i], button[title*="Perks" i]');
    const perksSection = perksBtn?.parentElement;
    const sockets = popupContainer.querySelector('[class*="sockets" i], [class*="Sockets" i], [class*="item-sockets" i], [class*="ItemSockets" i], [class*="ItemDetails" i], [class*="item-details" i], [class*="body" i], [class*="content" i]');
    const insertTarget = perksSection || sockets || summaryEl || popupContainer;

    if (insertTarget) {
      const detailsCard = document.createElement('div');
      detailsCard.className = 'aegis-popup-details-card';
      detailsCard.setAttribute('data-aegis-details', 'true');

      const stopDismiss = (e: Event) => {
        e.stopPropagation();
      };
      detailsCard.addEventListener('pointerdown', stopDismiss);
      detailsCard.addEventListener('mousedown', stopDismiss);
      detailsCard.addEventListener('mouseup', stopDismiss);
      detailsCard.addEventListener('click', stopDismiss);
      detailsCard.addEventListener('touchstart', stopDismiss);
      detailsCard.addEventListener('touchend', stopDismiss);

      if (hasDualData) {
        safeSetInnerHTML(detailsCard, renderDualModeDetailsCardHtml(dualInfo!, equippedMasterwork));
      } else if (sheetWeapon) {
        safeSetInnerHTML(detailsCard, renderSingleModeDetailsCardHtml(sheetWeapon, sheetPerks, equippedMasterwork));
      }

      const attachDetailsCard = () => {
        if (!popupContainer.isConnected) return;
        detailsCard.style.removeProperty('width');
        detailsCard.style.removeProperty('min-width');
        detailsCard.classList.toggle('aegis-auto-width', contentState.aegisTooltipWidthMode === 'auto');
        const panelWidth = contentState.aegisTooltipWidthMode === 'auto'
          ? measurePerkCardWidth(detailsCard, hasDualData ? 500 : 280)
          : (hasDualData ? 560 : contentState.aegisTooltipWidth);
        positionSidePanelCard(detailsCard, popupContainer, insertTarget, {
          panelWidth,
          setMinWidthAndVar: true,
          checkInsertParent: true,
        });
      };

      attachDetailsCard();
      contentState.activeDetailsTimeout = setTimeout(attachDetailsCard, 150);
    }
  }
}
