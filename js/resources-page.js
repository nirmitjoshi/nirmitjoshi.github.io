/* ==========================================================================
   Public Library (/library.html)
   - FTS5 keyword search (on Enter / click) + rate-limited Ask AI (5/IP/day)
   - Kind filter pills + scrollable inline #tag strip + 1-click JSON export
   ========================================================================== */

(function () {
  'use strict';

  var listEl = document.getElementById('vault-pub-list');
  if (!listEl) return;

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var urlParams = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();
  var apiBase = (urlParams.get('api') || '').replace(/\/+$/, '');

  var searchEl = document.getElementById('vault-pub-search');
  var inputClearBtn = document.getElementById('vault-pub-input-clear');
  var searchBtn = document.getElementById('vault-pub-search-btn');
  var askBtn = document.getElementById('vault-pub-ask-btn');
  var askQuotaEl = document.getElementById('vault-pub-ask-quota');
  var downloadEl = document.getElementById('vault-pub-download');
  var kindsEl = document.getElementById('vault-pub-kinds');
  var activeTagEl = document.getElementById('vault-pub-active-tag');
  var askPanel = document.getElementById('vault-pub-ask-panel');
  var boxTitleEl = document.getElementById('vault-pub-box-title');
  var countEl = document.getElementById('vault-pub-count');
  var resultsClearBtn = document.getElementById('vault-pub-results-clear');
  var moreWrap = document.getElementById('vault-pub-more-wrap');
  var moreBtn = document.getElementById('vault-pub-more-btn');

  if (downloadEl && apiBase) {
    downloadEl.href = apiBase + '/public/vault.json';
  }

  var ARROW_SVG =
    '<svg class="vault-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>';
  var REASON_ARROW_SVG =
    '<svg class="vault-reason-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 2v5.5h6.5M6.5 5L9 7.5 6.5 10"/></svg>';
  var searchSeq = 0;
  var askSeq = 0;

  var state = {
    q: '',
    kind: 'all',
    tag: '',
    offset: 0,
    limit: 50,
    total: 0,
    totalAll: 0,
    items: [],
    hasSearched: false,
    askRemaining: null,
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatYmdToDmy(ymd) {
    var m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (m[3] + '-' + m[2] + '-' + m[1]) : String(ymd || '');
  }

  function renderCardHtml(it, reason) {
    var tagsStrip = (it.tags && it.tags.length)
      ? '<span class="vault-tags-wrap">' +
          '<span class="vault-tags-scroll">' +
            it.tags.map(function (t) {
              return '<button type="button" class="vault-tag" data-tag="' + esc(t) + '">#' + esc(t) + '</button>';
            }).join('') +
          '</span>' +
          '<span class="vault-tags-more" aria-hidden="true">…</span>' +
        '</span>'
      : '<span class="vault-tags-wrap"></span>';

    return (
      '<article class="vault-card">' +
        '<div class="vault-card-top">' +
          '<a class="vault-card-title" href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' +
            '<span>' + esc(it.title) + '</span>' + ARROW_SVG +
          '</a>' +
        '</div>' +
        '<div class="vault-card-meta">' +
          '<span class="vault-badge vault-badge--kind">' + esc(it.kind) + '</span>' +
          tagsStrip +
          (it.added ? '<span class="vault-date">' + esc(formatYmdToDmy(it.added)) + '</span>' : '') +
        '</div>' +
        (reason ? '<p class="vault-ask-reason">' + REASON_ARROW_SVG + esc(reason) + '</p>' : '') +
        (it.summary ? '<p class="vault-card-summary">' + esc(it.summary) + '</p>' : '') +
      '</article>'
    );
  }

  function renderActiveTagBar() {
    if (!activeTagEl) return;
    if (!state.tag) {
      activeTagEl.hidden = true;
      activeTagEl.innerHTML = '';
      return;
    }
    activeTagEl.hidden = false;
    activeTagEl.innerHTML =
      '<span>filtered by tag <strong>#' + esc(state.tag) + '</strong></span>' +
      '<button type="button" class="vault-tag-clear" id="vault-pub-clear-tag">clear</button>';
    var clearBtn = document.getElementById('vault-pub-clear-tag');
    if (clearBtn) {
      clearBtn.onclick = function () {
        state.tag = '';
        renderActiveTagBar();
        fetchVault(false);
      };
    }
  }

  function renderList(append) {
    if (countEl) {
      countEl.textContent = state.total + (state.total === 1 ? ' item' : ' items');
    }
    if (!state.items.length) {
      listEl.innerHTML = '<div class="log-empty">no matching items found.</div>';
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    listEl.innerHTML = state.items.map(function (it) { return renderCardHtml(it, ''); }).join('');
    if (moreWrap) {
      moreWrap.hidden = state.items.length >= state.total;
    }
    bindTagClicks(listEl);
  }

  function bindTagClicks(container) {
    container.querySelectorAll('[data-tag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tag = btn.dataset.tag;
        renderActiveTagBar();
        fetchVault(false);
      });
    });
    container.querySelectorAll('.vault-tags-wrap').forEach(function (wrap) {
      var scroller = wrap.querySelector('.vault-tags-scroll');
      if (!scroller) return;
      function update() {
        var hasMore = scroller.scrollWidth - scroller.scrollLeft - scroller.clientWidth > 3;
        wrap.classList.toggle('has-more', hasMore);
      }
      scroller.addEventListener('scroll', update, { passive: true });
      requestAnimationFrame(update);
    });
  }

  function syncInputClear() {
    if (inputClearBtn && searchEl) {
      inputClearBtn.hidden = !searchEl.value;
    }
  }

  function clearSearchInputOnly() {
    if (searchEl) searchEl.value = '';
    state.q = '';
    syncInputClear();
  }

  function closeAskPanel() {
    askPanel.hidden = true;
    clearSearchInputOnly();
  }

  function renderIdlePrompt() {
    if (boxTitleEl) boxTitleEl.textContent = 'library';
    if (resultsClearBtn) resultsClearBtn.hidden = true;
    if (countEl) {
      countEl.textContent = state.totalAll
        ? (state.totalAll + ' items')
        : 'library';
    }
    listEl.innerHTML =
      '<div class="log-empty">Press enter to search, or click ask ai to ask in plain language.</div>';
    if (moreWrap) moreWrap.hidden = true;
  }

  function hasActiveFilter() {
    return Boolean(state.q || state.tag || state.kind !== 'all');
  }

  function fetchVaultMeta() {
    var endpoint = (apiBase ? apiBase + '/public/vault' : '/api/public/vault') + '?meta=1';
    fetch(endpoint, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (typeof data.total === 'number') state.totalAll = data.total;
        if (typeof data.askRemaining === 'number') {
          state.askRemaining = data.askRemaining;
          updateAskButtonLabel(false);
        }
        if (!state.hasSearched) renderIdlePrompt();
      })
      .catch(function () {
        if (!state.hasSearched) renderIdlePrompt();
      });
  }

  function fetchVault(append) {
    if (!append && !hasActiveFilter()) {
      searchSeq++;
      state.hasSearched = false;
      state.items = [];
      if (searchBtn) { searchBtn.disabled = false; searchBtn.textContent = 'search'; }
      if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = 'load more'; }
      renderIdlePrompt();
      return;
    }
    var seq = ++searchSeq;
    state.hasSearched = true;
    if (boxTitleEl) boxTitleEl.textContent = 'search results';
    if (resultsClearBtn) resultsClearBtn.hidden = false;
    if (append) {
      if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'loading...'; }
    } else {
      state.offset = 0;
      if (searchBtn) { searchBtn.disabled = true; searchBtn.textContent = 'searching...'; }
      listEl.innerHTML = '<div class="log-loading">searching...</div>';
    }
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.tag) params.set('tag', state.tag);
    params.set('limit', String(state.limit));
    params.set('offset', String(state.offset));
    if (state.kind !== 'all') params.set('kind', state.kind);

    var endpoint = (apiBase ? apiBase + '/public/vault' : '/api/public/vault') + '?' + params.toString();
    fetch(endpoint, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (seq !== searchSeq) return;
        var nextItems = Array.isArray(data.items) ? data.items : [];
        state.items = append ? state.items.concat(nextItems) : nextItems;
        state.total = typeof data.total === 'number' ? data.total : state.items.length;
        if (typeof data.askRemaining === 'number') {
          state.askRemaining = data.askRemaining;
          updateAskButtonLabel(false);
        }
        renderList(append);
      })
      .catch(function () {
        if (seq !== searchSeq) return;
        if (!append) {
          state.items = [];
          state.total = 0;
          listEl.innerHTML = '<div class="log-empty">unable to load resources right now.</div>';
        }
      })
      .finally(function () {
        if (seq !== searchSeq) return;
        if (searchBtn) { searchBtn.disabled = false; searchBtn.textContent = 'search'; }
        if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = 'load more'; }
      });
  }

  function updateAskButtonLabel(loading) {
    if (askBtn) {
      var labelSpan = askBtn.querySelector('span');
      if (labelSpan) labelSpan.textContent = loading ? 'thinking...' : 'ask ai';
      askBtn.disabled = Boolean(loading);
      if (state.askRemaining !== null) {
        askBtn.title = state.askRemaining + ' Ask AI queries left today';
      }
    }
    if (askQuotaEl) {
      askQuotaEl.textContent = (!loading && state.askRemaining !== null) ? ('· ' + state.askRemaining) : '';
    }
  }

  function runAskAi() {
    var query = (searchEl ? searchEl.value : '').trim();
    if (!query) {
      if (searchEl) searchEl.focus();
      return;
    }
    var seq = ++askSeq;
    updateAskButtonLabel(true);
    askPanel.hidden = false;
    askPanel.innerHTML =
      '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>ask ai</span></span><span class="pbox-meta">searching...</span></div>' +
      '<div class="log-loading">finding minimal resources for your query...</div>';

    var endpoint = apiBase ? apiBase + '/public/vault/ask' : '/api/public/vault/ask';
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: query,
        kind: state.kind !== 'all' ? state.kind : '',
      }),
    })
      .then(function (r) {
        return r.json().then(function (d) { return { status: r.status, data: d }; });
      })
      .then(function (res) {
        if (seq !== askSeq) return;
        if (typeof res.data.remaining === 'number') {
          state.askRemaining = res.data.remaining;
        }
        updateAskButtonLabel(false);

        if (res.status === 429 || res.status >= 400) {
          askPanel.innerHTML =
            '<div class="pbox-header">' +
              '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>ask ai</span></span>' +
              '<button type="button" class="vault-tag-clear" id="vault-pub-ask-close">close</button>' +
            '</div>' +
            '<div class="vault-ask-body"><p class="vault-ask-note">' + esc(res.data.error || 'Ask AI unavailable right now.') + '</p></div>';
          var cb = document.getElementById('vault-pub-ask-close');
          if (cb) cb.onclick = closeAskPanel;
          return;
        }

        var picks = Array.isArray(res.data.picks) ? res.data.picks : [];
        var remLabel = state.askRemaining !== null ? (state.askRemaining + ' left today') : '';
        askPanel.innerHTML =
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>ask ai</span></span>' +
            '<span class="pbox-actions">' +
              (remLabel ? '<span class="pbox-meta">' + esc(remLabel) + '</span>' : '') +
              '<button type="button" class="vault-tag-clear" id="vault-pub-ask-close">close</button>' +
            '</span>' +
          '</div>' +
          '<div class="vault-ask-body">' +
            (res.data.note ? '<p class="vault-ask-note">' + esc(res.data.note) + '</p>' : '') +
            (picks.length
              ? picks.map(function (p) { return p.item ? renderCardHtml(p.item, p.reason) : ''; }).join('')
              : '<div class="log-empty">no matching resources picked.</div>') +
          '</div>';
        bindTagClicks(askPanel);
        var closeBtn = document.getElementById('vault-pub-ask-close');
        if (closeBtn) closeBtn.onclick = closeAskPanel;
      })
      .catch(function () {
        if (seq !== askSeq) return;
        updateAskButtonLabel(false);
        askPanel.innerHTML =
          '<div class="pbox-header">' +
            '<span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>ask ai</span></span>' +
            '<button type="button" class="vault-tag-clear" id="vault-pub-ask-close">close</button>' +
          '</div>' +
          '<div class="log-empty">ask ai request failed. keyword search still works.</div>';
        var closeErrBtn = document.getElementById('vault-pub-ask-close');
        if (closeErrBtn) closeErrBtn.onclick = closeAskPanel;
      });
  }

  function pulseButton(btn) {
    if (!btn) return;
    btn.classList.remove('is-pressed');
    void btn.offsetWidth;
    btn.classList.add('is-pressed');
    setTimeout(function () { btn.classList.remove('is-pressed'); }, 180);
  }

  if (searchEl) {
    searchEl.addEventListener('input', syncInputClear);
    searchEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        pulseButton(searchBtn);
        state.q = searchEl.value.trim();
        fetchVault(false);
      }
    });
  }

  if (inputClearBtn) {
    inputClearBtn.addEventListener('click', function () {
      if (!searchEl) return;
      searchEl.value = '';
      syncInputClear();
      searchEl.focus();
    });
  }

  if (resultsClearBtn) {
    resultsClearBtn.addEventListener('click', function () {
      searchSeq++;
      clearSearchInputOnly();
      state.tag = '';
      state.kind = 'all';
      state.hasSearched = false;
      state.items = [];
      if (kindsEl) {
        kindsEl.querySelectorAll('.filter-pill').forEach(function (b) {
          b.classList.toggle('is-active', b.dataset.kind === 'all');
        });
      }
      if (searchBtn) { searchBtn.disabled = false; searchBtn.textContent = 'search'; }
      if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = 'load more'; }
      renderActiveTagBar();
      renderIdlePrompt();
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && askPanel && !askPanel.hidden) {
      closeAskPanel();
    }
  });

  if (searchBtn) {
    searchBtn.addEventListener('click', function () {
      state.q = (searchEl ? searchEl.value : '').trim();
      fetchVault(false);
    });
  }
  if (askBtn) askBtn.addEventListener('click', runAskAi);
  if (moreBtn) {
    moreBtn.addEventListener('click', function () {
      state.offset = state.items.length;
      fetchVault(true);
    });
  }
  if (kindsEl) {
    kindsEl.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-kind]');
      if (!btn) return;
      state.kind = btn.dataset.kind;
      kindsEl.querySelectorAll('.filter-pill').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      fetchVault(false);
    });
  }

  fetchVaultMeta();
})();
