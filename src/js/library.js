import { esc } from '../shared/js/format.js';
import { icon } from '../shared/js/icons.js';
import {
  LIBRARY_IDLE_COPY,
  LIBRARY_EMPTY_COPY,
  LIBRARY_LOADING_COPY,
  renderLibraryItem,
  renderAskPanel,
  updateTagStripFades,
} from '../shared/js/library-ui.js';

const PAGE_SIZE = 30;

const state = {
  q: '',
  kind: 'all',
  tag: '',
  offset: 0,
  total: 0,
  catalogTotal: 0,
  items: [],
  hasSearched: false,
  loading: false,
  askRemaining: null,
  lastAskQuery: '',
};

function els() {
  return {
    input: document.getElementById('vault-pub-search'),
    clearInput: document.getElementById('vault-pub-input-clear'),
    searchBtn: document.getElementById('vault-pub-search-btn'),
    askBtn: document.getElementById('vault-pub-ask-btn'),
    askQuota: document.getElementById('vault-pub-ask-quota'),
    kinds: document.getElementById('vault-pub-kinds'),
    activeTag: document.getElementById('vault-pub-active-tag'),
    askPanel: document.getElementById('vault-pub-ask-panel'),
    count: document.getElementById('vault-pub-count'),
    clearResults: document.getElementById('vault-pub-results-clear'),
    list: document.getElementById('vault-pub-list'),
    moreWrap: document.getElementById('vault-pub-more-wrap'),
    moreBtn: document.getElementById('vault-pub-more-btn'),
  };
}

function updateQuotaUi() {
  const { askQuota, askBtn } = els();
  if (!askQuota) return;
  if (typeof state.askRemaining === 'number') {
    askQuota.textContent = `(${state.askRemaining})`;
    if (askBtn) askBtn.disabled = state.askRemaining <= 0;
  } else {
    askQuota.textContent = '';
  }
}

function syncControls() {
  const { input, clearInput, kinds, activeTag, count, clearResults, moreWrap } = els();
  const hasText = Boolean(input && input.value.trim());
  if (clearInput) clearInput.hidden = !hasText;

  if (kinds) {
    for (const btn of kinds.querySelectorAll('[data-kind]')) {
      const active = btn.dataset.kind === state.kind;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  if (activeTag) {
    if (state.tag) {
      activeTag.hidden = false;
      activeTag.innerHTML = `<span>filtered by #${esc(state.tag)}</span>` +
        `<button type="button" class="btn btn--sm" data-clear-tag>${icon('close', 14)} clear</button>`;
    } else {
      activeTag.hidden = true;
      activeTag.innerHTML = '';
    }
  }

  const isFiltered = state.hasSearched || Boolean(state.q) || state.kind !== 'all' || Boolean(state.tag);
  if (clearResults) clearResults.hidden = !isFiltered;

  if (count) {
    const n = state.hasSearched ? state.total : state.catalogTotal;
    count.textContent = `${n} ${n === 1 ? 'item' : 'items'}`;
  }

  if (moreWrap) {
    moreWrap.hidden = !state.hasSearched || state.items.length >= state.total;
  }
}

function renderList() {
  const { list } = els();
  if (!list) return;
  syncControls();

  if (state.loading && !state.items.length) {
    list.innerHTML = `<div class="state-loading">${esc(LIBRARY_LOADING_COPY)}</div>`;
    return;
  }

  if (!state.hasSearched) {
    list.innerHTML = `<div class="state-empty">${esc(LIBRARY_IDLE_COPY)}</div>`;
    return;
  }

  if (!state.items.length) {
    list.innerHTML = `<div class="state-empty">${esc(LIBRARY_EMPTY_COPY)}</div>`;
    return;
  }

  list.innerHTML = `<div class="vault-list">${state.items.map((it) => renderLibraryItem(it)).join('')}</div>`;
  updateTagStripFades(list);
}

async function fetchMeta() {
  try {
    const resp = await fetch('/api/public/vault?meta=1');
    if (!resp.ok) return;
    const data = await resp.json();
    state.catalogTotal = Number(data.total || 0);
    if (typeof data.askRemaining === 'number') state.askRemaining = data.askRemaining;
    updateQuotaUi();
    syncControls();
  } catch {
    // ignore transient meta failures
  }
}

async function runSearch({ append = false } = {}) {
  const { input, list } = els();
  state.q = input ? input.value.trim() : '';

  if (!state.q && state.kind === 'all' && !state.tag) {
    state.hasSearched = false;
    state.items = [];
    state.offset = 0;
    state.total = 0;
    renderList();
    return;
  }

  if (!append) {
    state.offset = 0;
    state.items = [];
  }

  state.hasSearched = true;
  state.loading = true;
  renderList();

  const params = new URLSearchParams();
  if (state.q) params.set('q', state.q);
  if (state.kind !== 'all') params.set('kind', state.kind);
  if (state.tag) params.set('tag', state.tag);
  params.set('limit', String(PAGE_SIZE));
  params.set('offset', String(state.offset));

  try {
    const resp = await fetch(`/api/public/vault?${params.toString()}`);
    if (!resp.ok) throw new Error('Search request failed.');
    const data = await resp.json();
    const batch = Array.isArray(data.items) ? data.items : [];
    state.items = append ? state.items.concat(batch) : batch;
    state.total = Number(data.total || state.items.length);
    state.offset = state.items.length;
    if (typeof data.askRemaining === 'number') {
      state.askRemaining = data.askRemaining;
      updateQuotaUi();
    }
  } catch (err) {
    if (list && !append) {
      list.innerHTML = `<div class="pbox-body"><div class="state-error"><span>${esc(err.message || 'Search failed.')}</span><button type="button" class="btn btn--sm" data-search-retry>${icon('renew', 14)} retry</button></div></div>`;
      const retry = list.querySelector('[data-search-retry]');
      if (retry) retry.addEventListener('click', () => runSearch({ append: false }));
      state.loading = false;
      syncControls();
      return;
    }
  } finally {
    state.loading = false;
  }
  renderList();
}

async function runAsk(queryOverride) {
  const { input, askPanel } = els();
  const query = String(queryOverride != null ? queryOverride : (input ? input.value : '')).trim();
  if (!query) {
    if (input) input.focus();
    if (askPanel) {
      askPanel.hidden = false;
      askPanel.innerHTML = renderAskPanel({ error: 'enter a question first.' });
    }
    return;
  }
  if (!askPanel) return;

  state.lastAskQuery = query;
  askPanel.hidden = false;
  askPanel.innerHTML = renderAskPanel({ loading: true });

  try {
    const resp = await fetch('/api/public/vault/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, kind: state.kind === 'all' ? '' : state.kind }),
    });
    const data = await resp.json().catch(() => ({}));
    if (typeof data.remaining === 'number') {
      state.askRemaining = data.remaining;
      updateQuotaUi();
    }
    if (!resp.ok) {
      askPanel.innerHTML = renderAskPanel({
        error: data.error || 'Could not complete ask ai request.',
      });
      return;
    }
    askPanel.innerHTML = renderAskPanel({
      note: data.note || '',
      picks: Array.isArray(data.picks) ? data.picks : [],
    });
    updateTagStripFades(askPanel);
  } catch {
    askPanel.innerHTML = renderAskPanel({
      error: 'Network error while contacting ask ai.',
    });
  }
}

function resetAll() {
  const { input } = els();
  if (input) input.value = '';
  state.q = '';
  state.kind = 'all';
  state.tag = '';
  state.offset = 0;
  state.total = 0;
  state.items = [];
  state.hasSearched = false;
  renderList();
}

function boot() {
  const {
    input, clearInput, searchBtn, askBtn, kinds, activeTag, askPanel, clearResults, list, moreBtn,
  } = els();

  if (clearInput) clearInput.innerHTML = icon('close', 14);

  if (input) {
    input.addEventListener('input', () => {
      if (clearInput) clearInput.hidden = !input.value.trim();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch({ append: false });
      }
    });
  }

  if (clearInput) {
    clearInput.addEventListener('click', () => {
      if (input) {
        input.value = '';
        input.focus();
      }
      state.q = '';
      clearInput.hidden = true;
      runSearch({ append: false });
    });
  }

  if (searchBtn) searchBtn.addEventListener('click', () => runSearch({ append: false }));
  if (askBtn) askBtn.addEventListener('click', () => runAsk());
  if (clearResults) clearResults.addEventListener('click', () => resetAll());
  if (moreBtn) moreBtn.addEventListener('click', () => runSearch({ append: true }));

  if (kinds) {
    kinds.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-kind]');
      if (!btn) return;
      state.kind = btn.dataset.kind || 'all';
      runSearch({ append: false });
    });
  }

  if (activeTag) {
    activeTag.addEventListener('click', (e) => {
      if (e.target.closest('[data-clear-tag]')) {
        state.tag = '';
        runSearch({ append: false });
      }
    });
  }

  const handleTagClick = (e) => {
    const tagBtn = e.target.closest('[data-vault-tag]');
    if (!tagBtn) return;
    const tag = tagBtn.dataset.vaultTag || '';
    if (!tag) return;
    state.tag = tag;
    runSearch({ append: false });
  };

  if (list) list.addEventListener('click', handleTagClick);

  if (askPanel) {
    askPanel.addEventListener('click', (e) => {
      if (e.target.closest('[data-ask-close]')) {
        askPanel.hidden = true;
        askPanel.innerHTML = '';
        return;
      }
      if (e.target.closest('[data-ask-retry]')) {
        runAsk(state.lastAskQuery);
        return;
      }
      handleTagClick(e);
    });
  }

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (list) updateTagStripFades(list);
      if (askPanel && !askPanel.hidden) updateTagStripFades(askPanel);
    });
  });

  renderList();
  fetchMeta();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
