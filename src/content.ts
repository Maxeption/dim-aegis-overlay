import { hideTooltip } from './tooltip';
import { removeArmoryEnhancements } from './content/armory';
import { initBadgePresentationQueue, scheduleBadgePresentation } from './content/badges';
import { addDiagnosticLog, initDiagnosticListener } from './content/diagnostics';
import { scheduleOpacityUpdate, startDimmingObserver, updateBadgesOpacity } from './content/dimming-sync';
import { populateComboboxMenu, populateSourceFilter } from './content/explorer/combobox';
import { initAegisExplorer, renderResults, setExplorerTooltipHandler, updateExplorerTitles } from './content/explorer/panel';
import { getGradeLetterFromDisplay } from './content/grade-format';
import { IS_WINNOWER_HOST } from './content/host';
import { reprocessAllElements as reprocessAllElementsImpl, startItemObserver } from './content/item-processor';
import { showAegisToast, showPostUpdateNotice, showWelcomeModal, showWinnowerWelcomeModal } from './content/modals';
import {
  setupRegistryObserver as setupRegistryObserverImpl,
  updateNameToHashFromWishlist,
  updatePerkNameToHash,
  updatePerkNameToIcon,
} from './content/registry-sync';
import {
  evaluateAegisFiltering,
  getActiveAegisFilter,
  setupSearchFilterObserver as setupSearchFilterObserverImpl,
  setupSearchWidget as setupSearchWidgetImpl,
  updateAegisPillCount,
} from './content/search-widget';
import { initStorageSync, weaponDataMap } from './content/state';
import {
  clearHoverTimer,
  initScrollListener,
  refreshHoveredTooltip,
  setTooltipControllerDeps,
  showTooltipForElement,
} from './content/tooltip-controller';

export { getGradeLetterFromDisplay, weaponDataMap };

function setupRegistryObserver() {
  setupRegistryObserverImpl({
    onRefreshHoveredTooltip: refreshHoveredTooltip,
    onWeaponPerksLoaded: renderResults,
  });
}

function setupSearchWidget() {
  setupSearchWidgetImpl({
    populateSourceFilter: () => populateSourceFilter(renderResults),
    populateComboboxMenu: (id) => populateComboboxMenu(id, renderResults),
  });
}

function setupSearchFilterObserver() {
  setupSearchFilterObserverImpl({
    populateSourceFilter: () => populateSourceFilter(renderResults),
    populateComboboxMenu: (id) => populateComboboxMenu(id, renderResults),
  });
}

function reprocessAllElements() {
  reprocessAllElementsImpl({
    setupRegistryObserver,
    setupSearchFilterObserver,
    renderResults,
  });
}

// Bootstrap runtime wiring
initDiagnosticListener();
initScrollListener();
setTooltipControllerDeps({ setupRegistryObserver });
setExplorerTooltipHandler(showTooltipForElement);
initBadgePresentationQueue({
  onBatchDone: (items) => scheduleOpacityUpdate(items),
  onRenderResults: renderResults,
});

initStorageSync({
  onReprocessAll: reprocessAllElements,
  onScheduleBadgePresentation: scheduleBadgePresentation,
  onRenderResults: renderResults,
  onRebuildLanguageUi: () => {
    const existingPanel = document.querySelector('.aegis-explorer-panel');
    const existingFab = document.querySelector('.aegis-fab');
    if (existingPanel) existingPanel.remove();
    if (existingFab) existingFab.remove();
    if (!IS_WINNOWER_HOST) {
      initAegisExplorer();
    }
    const existingWidget = document.querySelector('.aegis-search-widget');
    if (existingWidget) existingWidget.remove();
    setupSearchWidget();
  },
  onUpdateExplorerTitles: updateExplorerTitles,
  onEvaluateFiltering: () => evaluateAegisFiltering(),
  onHideTooltip: hideTooltip,
  onRemoveArmory: removeArmoryEnhancements,
  onShowWelcome: () => {
    if (IS_WINNOWER_HOST) {
      showWinnowerWelcomeModal();
    } else {
      showWelcomeModal();
    }
  },
  onShowPostUpdateNotice: showPostUpdateNotice,
  onInitExplorer: initAegisExplorer,
  onClearHoverTimer: clearHoverTimer,
  onUpdateRegistries: (perkRegistry) => {
    updatePerkNameToIcon(perkRegistry);
    updatePerkNameToHash(perkRegistry);
  },
  onUpdateWishlistHashes: updateNameToHashFromWishlist,
  hasActiveFilter: () => !!getActiveAegisFilter(),
});

startItemObserver({
  setupRegistryObserver,
  setupSearchFilterObserver,
});

// Run initial scan once script loads
reprocessAllElements();
if (!IS_WINNOWER_HOST) {
  updateBadgesOpacity();
}
setupRegistryObserver();

startDimmingObserver({
  onAfterOpacityFlush: () => {
    if (getActiveAegisFilter()) updateAegisPillCount();
  },
});

// Setup initial log entry
addDiagnosticLog('Aegis isolated-world script initialized.');

// Handle incoming messages from the background script
chrome.runtime.onMessage.addListener((message) => {
  if (message.action === 'showToast') {
    showAegisToast(message.message);
  }
});

// Notify the background service worker that DIM is running
chrome.runtime.sendMessage({ action: 'dimLaunched' }).catch(() => {});
