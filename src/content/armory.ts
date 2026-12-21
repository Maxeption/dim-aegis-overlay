import { safeSetInnerHTML } from '../dom-utils';
import { t } from '../i18n';
import { AegisSheetWeapon, DualSheetInfo, ScoringResult, SheetPerksGroup } from '../types';
import { renderDualModeDetailsCardHtml, renderSingleModeDetailsCardHtml } from './details-card';
import { contentState } from './state';

/** Removes all injected Armory banners, cards, and wrapper rows. */
export function removeArmoryEnhancements() {
  document.querySelectorAll('.aegis-armory-banner, .aegis-armory-details-card, [data-aegis-armory-section]').forEach(el => el.remove());
  document.querySelectorAll('.aegis-armory-perks-row').forEach(row => {
    while (row.firstChild) {
      const child = row.firstChild;
      if ((child as HTMLElement).classList?.contains('aegis-armory-details-card')) {
        row.removeChild(child);
      } else {
        row.parentElement?.insertBefore(child, row);
      }
    }
    row.remove();
  });
}

/**
 * Injects Meta Category Ranking Banner & Integrated Aegis/Finnald Recommendations Card into DIM Armory.
 */
export function injectArmoryEnhancements(
  armoryContainer: HTMLElement,
  _result: ScoringResult,
  scoringSource: string,
  sheetWeapon?: AegisSheetWeapon,
  sheetPerks?: SheetPerksGroup,
  equippedMasterwork?: string,
  dualInfo?: DualSheetInfo
) {
  if (!contentState.aegisArmoryEnabled) return;

  const headerContainer = armoryContainer.querySelector('h1')?.parentElement
    || armoryContainer.querySelector<HTMLElement>('[class*="title" i], [class*="header" i]');
  if (headerContainer) {
    let banner = headerContainer.querySelector<HTMLElement>('.aegis-armory-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'aegis-armory-banner';
      const h1 = headerContainer.querySelector('h1');
      if (h1 && h1.nextElementSibling) {
        h1.after(banner);
      } else {
        headerContainer.appendChild(banner);
      }
    }

    // Build Banner HTML
    let bannerHtml = '';
    const hasDual = dualInfo && (dualInfo.sheetWeaponPvE || dualInfo.sheetWeaponPvP);

    if (hasDual) {
      const { sheetWeaponPvE, sheetWeaponPvP } = dualInfo;
      const pveTier = sheetWeaponPvE?.tier ? sheetWeaponPvE.tier.charAt(0).toLowerCase() : '';
      const pvpTier = sheetWeaponPvP?.tier ? sheetWeaponPvP.tier.charAt(0).toLowerCase() : '';

      bannerHtml = `
        ${sheetWeaponPvE?.tier ? `<span class="aegis-popup-meta-badge aegis-tier-${pveTier}">${t('armoryActivityTier', { activity: t('inlinePve'), tier: sheetWeaponPvE.tier })}</span>` : ''}
        ${sheetWeaponPvE?.rank ? `<span class="aegis-armory-rank-pill aegis-pve-pill">${t('armoryActivityRankInCategory', { activity: t('inlinePve'), rank: sheetWeaponPvE.rank })}</span>` : ''}
        ${sheetWeaponPvP?.tier ? `<span class="aegis-popup-meta-badge aegis-tier-${pvpTier}">${t('armoryActivityTier', { activity: t('inlinePvp'), tier: sheetWeaponPvP.tier })}</span>` : ''}
        ${sheetWeaponPvP?.rank ? `<span class="aegis-armory-rank-pill aegis-pvp-pill">${t('armoryActivityRankInCategory', { activity: t('inlinePvp'), rank: sheetWeaponPvP.rank })}</span>` : ''}
      `;
    } else if (sheetWeapon) {
      const tierLetter = sheetWeapon.tier ? sheetWeapon.tier.charAt(0).toLowerCase() : '';
      const tierClass = `aegis-tier-${tierLetter}`;
      const isPvP = scoringSource.toLowerCase().includes('finnald') || contentState.aegisMode === 'pvp';
      const pillClass = isPvP ? 'aegis-pvp-pill' : 'aegis-pve-pill';

      bannerHtml = `
        ${sheetWeapon.tier ? `<span class="aegis-popup-meta-badge ${tierClass}">${t('weaponTier', { tier: sheetWeapon.tier })}</span>` : ''}
        ${sheetWeapon.rank ? `<span class="aegis-armory-rank-pill ${pillClass}">${t('rankInCategory', { rank: sheetWeapon.rank })}</span>` : ''}
      `;
    }

    if (bannerHtml) {
      safeSetInnerHTML(banner, bannerHtml);
    }
  }

  // 2. Integrated Recommendations Section inside Armory (Placed next to DIM's Perks grid)
  const hasDualData = dualInfo && (dualInfo.sheetWeaponPvE || dualInfo.sheetWeaponPvP);
  const hasSingleData = sheetWeapon;

  if (hasDualData || hasSingleData) {
    // Find DIM's perks socket container (.kpKFmMZ7 containing perk sockets / .mDCuySCm / role="button")
    const allKpContainers = Array.from(armoryContainer.querySelectorAll<HTMLElement>('.kpKFmMZ7, [class*="kpKFmMZ7"]'));
    const perksContainer = allKpContainers.find(el =>
      el.querySelector('.mDCuySCm, [class*="mDCuySCm"], [role="button"], [class*="sockets" i], svg.e_nYedyn')
    ) || (allKpContainers.length > 1 ? allKpContainers[1] : allKpContainers[0]);

    let perksRow: HTMLElement | null = null;
    let armorySection: HTMLElement | null = null;

    if (perksContainer) {
      if (perksContainer.parentElement?.classList.contains('aegis-armory-perks-row')) {
        perksRow = perksContainer.parentElement as HTMLElement;
      } else {
        perksRow = document.createElement('div');
        perksRow.className = 'aegis-armory-perks-row';
        perksContainer.before(perksRow);
        perksRow.appendChild(perksContainer);
      }
      armorySection = perksRow.querySelector<HTMLElement>('.aegis-armory-details-card');
      if (!armorySection) {
        armorySection = document.createElement('div');
        armorySection.className = `aegis-popup-details-card aegis-armory-details-card ${hasDualData ? 'aegis-dual-card' : ''}`;
        armorySection.setAttribute('data-aegis-details', 'true');
        armorySection.setAttribute('data-aegis-armory-section', 'true');
        perksRow.appendChild(armorySection);
      }
    } else {
      armorySection = armoryContainer.querySelector<HTMLElement>('.aegis-armory-details-card');
      if (!armorySection) {
        armorySection = document.createElement('div');
        armorySection.className = `aegis-popup-details-card aegis-armory-details-card ${hasDualData ? 'aegis-dual-card' : ''}`;
        armorySection.setAttribute('data-aegis-details', 'true');
        armorySection.setAttribute('data-aegis-armory-section', 'true');

        const wishlistSection = armoryContainer.querySelector('.VehDTIoJ, [class*="VehDTIoJ"]');
        const alternateH2 = Array.from(armoryContainer.querySelectorAll('h2')).find(h => h.textContent?.includes('Alternate') || h.textContent?.includes('Your Items'));
        const insertAnchor = wishlistSection || alternateH2;

        if (insertAnchor && insertAnchor.parentElement === armoryContainer) {
          insertAnchor.before(armorySection);
        } else if (insertAnchor && insertAnchor.parentElement) {
          insertAnchor.parentElement.insertBefore(armorySection, insertAnchor);
        } else {
          armoryContainer.appendChild(armorySection);
        }
      }
    }

    if (hasDualData) {
      safeSetInnerHTML(armorySection, renderDualModeDetailsCardHtml(dualInfo!, equippedMasterwork));
    } else if (sheetWeapon) {
      safeSetInnerHTML(armorySection, renderSingleModeDetailsCardHtml(sheetWeapon, sheetPerks, equippedMasterwork));
    }
  }
}
