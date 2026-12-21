import { t } from '../i18n';
import { IS_WINNOWER_HOST } from './host';

const boundWelcomeModals = new WeakSet<HTMLElement>();

const WELCOME_KOFI_SVG = `
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M18 8h1a4 4 0 0 1 0 8h-1"></path>
    <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path>
    <line x1="6" y1="1" x2="6" y2="4"></line>
    <line x1="10" y1="1" x2="10" y2="4"></line>
    <line x1="14" y1="1" x2="14" y2="4"></line>
  </svg>
`;

function renderWelcomeKofiBar(): string {
  return `
    <div class="aegis-welcome-kofi-bar">
      <p class="aegis-welcome-kofi-copy">
        <strong>${t('welcomeKofiLead')}</strong> ${t('welcomeKofiBody')}
      </p>
      <a href="https://ko-fi.com/dilligafm8" target="_blank" rel="noopener noreferrer" class="aegis-welcome-kofi-btn">
        ${WELCOME_KOFI_SVG}
        <span>${t('supportOnKofi')}</span>
      </a>
    </div>
  `;
}

function getExtensionVersionLabel(): string {
  try {
    const version = chrome.runtime.getManifest?.().version;
    return version ? `v${version}` : '';
  } catch {
    return '';
  }
}

function getExtensionAssetUrl(filename: string): string {
  try {
    return chrome.runtime.getURL(filename);
  } catch {
    return filename;
  }
}

function bindWelcomeModal(backdrop: HTMLElement) {
  if (boundWelcomeModals.has(backdrop)) return;
  boundWelcomeModals.add(backdrop);
  const nextBtn = backdrop.querySelector('.aegis-welcome-next-btn') as HTMLButtonElement | null;
  const closeBtn = backdrop.querySelector('.aegis-welcome-close');
  const dontShowCheckbox = backdrop.querySelector('#aegis-welcome-dont-show') as HTMLInputElement | null;
  const tabs = backdrop.querySelectorAll<HTMLButtonElement>('.aegis-welcome-tab');
  const panels = backdrop.querySelectorAll<HTMLElement>('.aegis-welcome-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('data-tab');
      tabs.forEach(t => t.classList.toggle('active', t === tab));
      panels.forEach(p => p.classList.toggle('active', p.getAttribute('data-panel') === target));
    });
  });

  function dismissModal() {
    document.removeEventListener('keydown', onEscape, true);
    backdrop.remove();
    if (dontShowCheckbox?.checked) {
      try {
        void chrome.storage.local.set({ aegisWelcomeDismissed: true }).catch(console.error);
      } catch (error) {
        console.error(error);
      }
    }
  }

  const onEscape = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && backdrop.isConnected) {
      e.preventDefault();
      dismissModal();
    }
  };
  document.addEventListener('keydown', onEscape, true);

  nextBtn?.addEventListener('click', dismissModal);
  closeBtn?.addEventListener('click', dismissModal);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) dismissModal();
  });
}

export function showWelcomeModal() {
  const existing = document.querySelector<HTMLElement>('.aegis-welcome-backdrop');
  if (existing) {
    bindWelcomeModal(existing);
    return;
  }

  const versionLabel = getExtensionVersionLabel();
  const logoUrl = getExtensionAssetUrl('Pouka_Logo_128.png');
  const twoTierDemoUrl = getExtensionAssetUrl('two-tier-demo.png');
  const backdrop = document.createElement('div');
  backdrop.className = 'aegis-welcome-backdrop';

  backdrop.innerHTML = `
    <div class="aegis-welcome-modal">
      <div class="aegis-welcome-header">
        <div class="aegis-welcome-brand">
          <img src="${logoUrl}" class="aegis-welcome-logo" alt="DIM Aegis Overlay" />
          <div class="aegis-welcome-title-group">
            <div class="aegis-welcome-title-row">
              <span class="aegis-welcome-title">DIM Aegis Overlay</span>
              ${versionLabel ? `<span class="aegis-welcome-version">${versionLabel}</span>` : ''}
            </div>
            <p class="aegis-welcome-subtitle">${t('welcomeSubtitle')}</p>
          </div>
        </div>
        <button class="aegis-welcome-close" title="Dismiss">&times;</button>
      </div>

      <div class="aegis-welcome-tabs" role="tablist">
        <button type="button" class="aegis-welcome-tab active" data-tab="overview">${t('welcomeTabOverview')}</button>
        <button type="button" class="aegis-welcome-tab" data-tab="grades">${t('welcomeTabGrades')}</button>
        <button type="button" class="aegis-welcome-tab" data-tab="search">${t('welcomeTabSearch')}</button>
      </div>

      <div class="aegis-welcome-content">
        <div class="aegis-welcome-panel active" data-panel="overview">
          <div class="aegis-welcome-lead">
            <img src="${twoTierDemoUrl}" class="aegis-welcome-tile-demo" alt="2-Tier grade badge example" />
            <div class="aegis-welcome-lead-text">
              <p>
                Every weapon and armor piece in DIM gets a live grade badge from <strong>S+</strong> down to <strong>F</strong>, paired with hover tooltips and a side details panel showing exact perk matches, Masterwork picks, and strategic notes.
              </p>
            </div>
          </div>

          <ul class="aegis-welcome-list">
            <li><strong>Toolbar Settings:</strong> Click the Pouka icon in your browser toolbar to switch between <strong>Aegis (PvE)</strong>, <strong>Finnald (PvP)</strong>, <strong>Both</strong>, <strong>Light.gg</strong>, or your own DIM wishlist, and customize badge styles, colors, or separate tile-badge activity.</li>
            <li><strong>Database Explorer &amp; Chase List:</strong> Click the magnifying glass button in the bottom-right of DIM to browse full weapon/armor tables, compare frames, and track rolls you are hunting.</li>
            <li><strong>Vault Search + Bulk Tag/Lock:</strong> Type an <code class="filter-code">aegis:</code> filter (or pick one from the shield button in DIM's search bar), then click <strong>Select in DIM</strong> on the filter pill to load matches into DIM for bulk tagging or locking.</li>
          </ul>

          <p class="aegis-welcome-note">
            ${t('welcomeSourcesNote')}
          </p>
        </div>

        <div class="aegis-welcome-panel" data-panel="grades">
          <div>
            <div class="aegis-welcome-section-label">Standard Roll Grades</div>
            <div class="aegis-welcome-grade-table">
              <span class="grade-pill grade-s-pill">S+</span><span>Both main traits + Mag + Barrel + Origin matched</span>
              <span class="grade-pill grade-s-pill">S</span><span>Both main traits + Magazine matched</span>
              <span class="grade-pill grade-a-pill">A+</span><span>Both main traits + Barrel matched</span>
              <span class="grade-pill grade-a-pill">A</span><span>Both main traits matched</span>
              <span class="grade-pill grade-b-pill">B+</span><span>1 active trait + 1 selectable trait + Mag/Barrel</span>
              <span class="grade-pill grade-b-pill">B</span><span>1 active trait + 1 selectable recommended trait</span>
              <span class="grade-pill grade-c-pill">C</span><span>1 recommended trait + Mag or Barrel</span>
              <span class="grade-pill grade-d-pill">D</span><span>1 recommended trait only</span>
              <span class="grade-pill grade-f-pill">F</span><span>No recommended main traits matched</span>
            </div>
          </div>

          <div>
            <div class="aegis-welcome-section-label">Overlay Modes &amp; Symbols</div>
            <div class="aegis-welcome-symbols">
              <span class="aegis-welcome-sym-tag">BS+</span><span><strong>2-Tier Mode:</strong> Archetype tier + roll grade (B-tier weapon, S+ roll)</span>
              <span class="aegis-welcome-sym-tag">S | D</span><span><strong>Both Mode:</strong> PvE (Aegis) on left, PvP (Finnald) on right</span>
              <span class="aegis-welcome-sym-tag">F ➔ S+ / ▲</span><span><strong>Upgradeable:</strong> Better recommended perks exist in alternate columns</span>
              <span class="aegis-welcome-sym-tag">★ / ✦</span><span><strong>5/5 &amp; Omni:</strong> Matches all 5 slots (★) or every listed perk (✦)</span>
            </div>
          </div>

          <div class="aegis-welcome-chip-row">
            <span>Perk chips:</span>
            <span class="aegis-perk-chip aegis-chip-active">✓ Active</span>
            <span class="aegis-perk-chip aegis-chip-selectable">Selectable</span>
            <span class="aegis-perk-chip aegis-chip-missing">Missing</span>
          </div>
        </div>

        <div class="aegis-welcome-panel" data-panel="search">
          <div class="aegis-welcome-filter-columns">
            <div class="aegis-welcome-filter-group">
              <div class="aegis-welcome-section-label">Weapons</div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:god</code>
                <span>All S and S+ perk rolls</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:p:s+</code>
                <span>Exact perk roll grade</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:w:s</code>
                <span>Weapon archetype tier</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:bs+</code>
                <span>Exact 2-tier combo (B tier, S+ roll)</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:upgrade</code>
                <span>Rolls with better unselected perks</span>
              </div>
            </div>

            <div class="aegis-welcome-filter-group">
              <div class="aegis-welcome-section-label">Armor &amp; Operators</div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:a:2p:s</code>
                <span>2-piece armor set bonus tier</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:a:4p:a</code>
                <span>4-piece armor set bonus tier</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:a:s/a</code>
                <span>Combined 2pc / 4pc set bonus grade</span>
              </div>
              <div class="aegis-welcome-filter-item">
                <code class="filter-code">aegis:p:&gt;=b</code>
                <span>Range operators (&gt;, &gt;=, &lt;, &lt;=) work on p:, w:, 2p:, 4p:</span>
              </div>
            </div>
          </div>

          <p class="aegis-welcome-note">
            After filtering, click <strong>Select in DIM</strong> on the active filter pill below the search bar to load matching item IDs directly into DIM so you can tag, lock, or transfer them in bulk.
          </p>
        </div>
      </div>

      ${renderWelcomeKofiBar()}

      <div class="aegis-welcome-footer">
        <label class="aegis-welcome-dismiss-checkbox">
          <input type="checkbox" id="aegis-welcome-dont-show" />
          ${t('welcomeDontShowAgain')}
        </label>
        <button class="aegis-welcome-next-btn">${t('welcomeGetStarted')}</button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  bindWelcomeModal(backdrop);
}

/**
 * Single-card Winnower welcome modal describing what the extension does on
 * Winnower.
 */
export function showWinnowerWelcomeModal() {
  const existing = document.querySelector<HTMLElement>('.aegis-welcome-backdrop');
  if (existing) {
    bindWelcomeModal(existing);
    return;
  }

  const versionLabel = getExtensionVersionLabel();
  const logoUrl = getExtensionAssetUrl('Pouka_Logo_128.png');
  const backdrop = document.createElement('div');
  backdrop.className = 'aegis-welcome-backdrop';

  backdrop.innerHTML = `
    <div class="aegis-welcome-modal">
      <div class="aegis-welcome-header">
        <div class="aegis-welcome-brand">
          <img src="${logoUrl}" class="aegis-welcome-logo" alt="DIM Aegis Overlay" />
          <div class="aegis-welcome-title-group">
            <div class="aegis-welcome-title-row">
              <span class="aegis-welcome-title">${t('winnowerWelcomeTitle')}</span>
              ${versionLabel ? `<span class="aegis-welcome-version">${versionLabel}</span>` : ''}
            </div>
            <p class="aegis-welcome-subtitle">${t('winnowerWelcomeSubtitle')}</p>
          </div>
        </div>
        <button class="aegis-welcome-close" title="Dismiss">&times;</button>
      </div>

      <div class="aegis-welcome-content">
        <div class="aegis-welcome-panel active">
          <ul class="aegis-welcome-list">
            <li><strong>Grade badges</strong> appear under each weapon name and before each armor name using your badge-mode setting (including 2-Tier and Dual modes).</li>
            <li><strong>Hover tooltips</strong> on weapon names show analysis notes, recommended Masterwork, and matched / selectable / missing perk chips.</li>
            <li><strong>Pin to read:</strong> Click a badge or weapon name to pin the tooltip; click away, press Escape, or scroll to dismiss.</li>
          </ul>
          <p class="aegis-welcome-note">
            Grades here may differ from Winnower's own ratings: Aegis Overlay scores each roll against spreadsheet perks, while Winnower also weighs the rest of your vault. Click the Pouka icon in your browser toolbar to change settings for both sites.
          </p>
        </div>
      </div>

      ${renderWelcomeKofiBar()}

      <div class="aegis-welcome-footer">
        <label class="aegis-welcome-dismiss-checkbox">
          <input type="checkbox" id="aegis-welcome-dont-show" />
          ${t('welcomeDontShowAgain')}
        </label>
        <button class="aegis-welcome-next-btn">${t('welcomeGetStarted')}</button>
      </div>
    </div>
  `;

  document.body.appendChild(backdrop);

  bindWelcomeModal(backdrop);
}

export function showPostUpdateNotice(version: string) {
  if (!version || document.querySelector('.aegis-update-notice')) return;

  const logoUrl = getExtensionAssetUrl('Pouka_Logo_128.png');
  const notice = document.createElement('div');
  notice.className = `aegis-update-notice${IS_WINNOWER_HOST ? ' aegis-update-notice-winnower' : ''}`;
  notice.innerHTML = `
    <img src="${logoUrl}" class="aegis-update-notice-logo" alt="DIM Aegis Overlay" />
    <div class="aegis-update-notice-body">
      <span class="aegis-update-notice-title">${t('updatedToVersion', { version })}</span>
      <div class="aegis-update-notice-actions">
        <a href="https://github.com/Maxeption/dim-aegis-overlay/releases" target="_blank" rel="noopener noreferrer" class="aegis-update-notice-link">${t('releaseNotes')}</a>
        <a href="https://ko-fi.com/dilligafm8" target="_blank" rel="noopener noreferrer" class="aegis-update-notice-kofi">${WELCOME_KOFI_SVG}<span>${t('supportOnKofi')}</span></a>
      </div>
    </div>
    <button type="button" class="aegis-update-notice-close" title="Dismiss">&times;</button>
  `;

  const dismissNotice = () => {
    notice.remove();
    try {
      void chrome.storage.local.remove('aegisPendingUpdateNoticeVersion').catch(() => {});
    } catch {
      // Ignore storage errors if extension context was invalidated
    }
  };

  notice.querySelector('.aegis-update-notice-close')?.addEventListener('click', dismissNotice);
  notice.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', dismissNotice);
  });

  document.body.appendChild(notice);
}

/**
 * Creates and displays a toast notification on the page.
 */
export function showAegisToast(msg: string) {
  const existing = document.querySelector('.aegis-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = 'aegis-toast';

  const textHtml = `<span class="aegis-toast-text">${msg}</span>`;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`${textHtml}`, 'text/html');
  toast.replaceChildren(...Array.from(doc.body.childNodes));

  document.body.appendChild(toast);

  // Trigger CSS animations
  requestAnimationFrame(() => {
    toast.classList.add('visible');
  });

  // Hide and remove elements after delay
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 450);
  }, 4500);
}
