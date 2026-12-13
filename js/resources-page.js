/* ==========================================================================
   Public Resources Vault (/resources.html)
   - Instant FTS5 keyword search + rate-limited Ask AI (5/IP/day)
   - Kind pills, dynamic category Piru dropdown, tag click filter, Random
   - 1-click JSON download (/api/public/vault.json)
   ========================================================================== */

(function () {
  'use strict';

  var listEl = document.getElementById('vault-pub-list');
  if (!listEl) return;

  var isLocalDev = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  var urlParams = isLocalDev ? new URLSearchParams(window.location.search) : new URLSearchParams();
  var apiBase = (urlParams.get('api') || '').replace(/\/+$/, '');

  var searchEl = document.getElementById('vault-pub-search');
  var searchBtn = document.getElementById('vault-pub-search-btn');
  var askBtn = document.getElementById('vault-pub-ask-btn');
  var askQuotaEl = document.getElementById('vault-pub-ask-quota');
  var downloadEl = document.getElementById('vault-pub-download');
  var kindsEl = document.getElementById('vault-pub-kinds');
  var activeTagEl = document.getElementById('vault-pub-active-tag');
  var askPanel = document.getElementById('vault-pub-ask-panel');
  var countEl = document.getElementById('vault-pub-count');
  var moreWrap = document.getElementById('vault-pub-more-wrap');
  var moreBtn = document.getElementById('vault-pub-more-btn');

  if (downloadEl && apiBase) {
    downloadEl.href = apiBase + '/public/vault.json';
  }

  var CHEVRON_SVG =
    '<svg class="pselect-chevron" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 4.2L6 7.8L9.5 4.2"/></svg>';
  var ARROW_SVG =
    '<svg class="vault-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>';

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

  function createPiruSelect(mountEl, options, initialValue, onChange) {
    var value = initialValue;
    var wrap = document.createElement('div');
    wrap.className = 'pselect';

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'pselect-trigger';
    var labelSpan = document.createElement('span');
    trigger.appendChild(labelSpan);
    trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

    var menu = document.createElement('div');
    menu.className = 'pselect-menu';
    menu.hidden = true;

    function close() {
      wrap.classList.remove('is-open');
      menu.hidden = true;
    }

    function renderOptions(opts) {
      menu.textContent = '';
      var activeOpt = opts.find(function (o) { return o.value === value; }) || opts[0];
      if (activeOpt) {
        value = activeOpt.value;
        labelSpan.textContent = activeOpt.label;
      }
      opts.forEach(function (opt) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'pselect-option' + (opt.value === value ? ' is-selected' : '');
        btn.textContent = opt.label;
        btn.addEventListener('click', function () {
          value = opt.value;
          renderOptions(opts);
          close();
          if (onChange) onChange(value);
        });
        menu.appendChild(btn);
      });
    }

    trigger.addEventListener('click', function (e) {
      e.stopPropagation();
      var opening = menu.hidden;
      document.querySelectorAll('.pselect.is-open').forEach(function (el) {
        el.classList.remove('is-open');
        var m = el.querySelector('.pselect-menu');
        if (m) m.hidden = true;
      });
      if (opening) {
        wrap.classList.add('is-open');
        menu.hidden = false;
      }
    });

    document.addEventListener('click', function (e) { if (!wrap.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    mountEl.textContent = '';
    mountEl.appendChild(wrap);
    renderOptions(options);

    return {
      setOptions: function (nextOpts, nextVal) {
        if (nextVal !== undefined) value = nextVal;
        renderOptions(nextOpts);
      },
    };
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
          (it.added ? '<span class="vault-date">' + esc(it.added) + '</span>' : '') +
        '</div>' +
        (reason ? '<p class="vault-ask-reason">↳ ' + esc(reason) + '</p>' : '') +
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
      listEl.innerHTML = '<div class="log-empty">no matching resources found.</div>';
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

  function renderIdlePrompt() {
    if (countEl) {
      countEl.textContent = state.totalAll
        ? (state.totalAll + ' items')
        : 'library';
    }
    listEl.innerHTML =
      '<div class="vault-idle">' +
        '<p class="vault-idle-lead">Press <strong>enter</strong> for keyword search, or click <strong>ask ai</strong> in plain English to get a curated list for any topic.</p>' +
        '<div class="vault-idle-examples">' +
          '<button type="button" class="vault-example" data-ex="how transformers and attention actually work">"how transformers and attention actually work"</button>' +
          '<button type="button" class="vault-example" data-ex="best resources to learn CUDA and GPU programming">"best resources to learn CUDA and GPU programming"</button>' +
        '</div>' +
      '</div>';
    listEl.querySelectorAll('[data-ex]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (searchEl) {
          searchEl.value = btn.dataset.ex;
          state.q = btn.dataset.ex;
          searchEl.focus();
        }
      });
    });
    if (moreWrap) moreWrap.hidden = true;
  }

  function hasActiveFilter() {
    return Boolean(state.q || state.tag);
  }

  function fetchVaultMeta() {
    var endpoint = (apiBase ? apiBase + '/public/vault' : '/api/public/vault') + '?limit=1';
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
      state.hasSearched = false;
      state.items = [];
      renderIdlePrompt();
      return;
    }
    state.hasSearched = true;
    if (!append) {
      state.offset = 0;
      listEl.innerHTML = '<div class="log-loading">searching resources...</div>';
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
        if (!append) {
          state.items = [];
          state.total = 0;
          listEl.innerHTML = '<div class="log-empty">unable to load resources right now.</div>';
        }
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
          if (cb) cb.onclick = function () { askPanel.hidden = true; };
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
        if (closeBtn) closeBtn.onclick = function () { askPanel.hidden = true; };
      })
      .catch(function () {
        updateAskButtonLabel(false);
        askPanel.innerHTML =
          '<div class="pbox-header"><span class="pbox-title"><span class="pbox-pip" aria-hidden="true"></span><span>ask ai</span></span></div>' +
          '<div class="log-empty">ask ai request failed. keyword search still works.</div>';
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
    searchEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        pulseButton(searchBtn);
        state.q = searchEl.value.trim();
        fetchVault(false);
      }
    });
    searchEl.addEventListener('search', function () {
      if (!searchEl.value.trim() && state.q) {
        state.q = '';
        fetchVault(false);
      }
    });
  }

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
