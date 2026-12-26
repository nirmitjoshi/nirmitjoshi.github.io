---
title: Library
description: Curated papers, articles, repos, videos, and books synced from ludwigabap.com and my own library
permalink: /library.html
---

# Library

<p class="vault-intro">
  Things I have saved to read, watch, or come back to: technical papers and repos, along with non-tech essays, books, and random finds. Synced daily from
  <a href="https://ludwigabap.com" target="_blank" rel="noopener noreferrer">Ludwig's site</a>
  and my own bookmarks. You can also
  <a id="vault-pub-download" href="/api/public/vault.json" download="nirmit-library.json">download the latest JSON</a>.
</p>

<div class="vault-toolbar">
  <div class="vault-search-row">
    <div class="vault-input-wrap">
      <input type="text" id="vault-pub-search" class="vault-search-input" placeholder="search or ask ai..." autocomplete="off" />
      <button type="button" id="vault-pub-input-clear" class="vault-input-clear" aria-label="Clear search text" hidden></button>
    </div>
    <button type="button" id="vault-pub-search-btn" class="btn">search</button>
    <button type="button" id="vault-pub-ask-btn" class="btn btn--primary"><span>ask ai</span><span id="vault-pub-ask-quota" class="vault-ask-quota"></span></button>
  </div>
  <div class="vault-controls-row">
    <div class="filter-strip" id="vault-pub-kinds" role="tablist" aria-label="Filter item kind">
      <button type="button" class="filter-chip is-active" data-kind="all" role="tab" aria-selected="true">all</button>
      <button type="button" class="filter-chip" data-kind="paper" role="tab" aria-selected="false">papers</button>
      <button type="button" class="filter-chip" data-kind="article" role="tab" aria-selected="false">articles</button>
      <button type="button" class="filter-chip" data-kind="repo" role="tab" aria-selected="false">repos</button>
      <button type="button" class="filter-chip" data-kind="video" role="tab" aria-selected="false">videos</button>
      <button type="button" class="filter-chip" data-kind="book" role="tab" aria-selected="false">books</button>
    </div>
  </div>
</div>

<div id="vault-pub-active-tag" class="active-filter-bar" hidden></div>

<div id="vault-pub-ask-panel" class="pbox pbox--blush vault-ask-panel" hidden></div>

<div class="pbox pbox--window">
  <div class="pbox-header">
    <span class="pbox-title">
      <span class="pbox-pip" aria-hidden="true"></span>
      <span id="vault-pub-box-title">library</span>
    </span>
    <span class="pbox-actions">
      <span class="pbox-meta" id="vault-pub-count">0 items</span>
      <button type="button" id="vault-pub-results-clear" class="btn btn--sm" hidden>clear</button>
    </span>
  </div>
  <div id="vault-pub-list">
    <div class="state-empty">Press enter to search, or click ask ai to ask in plain language.</div>
  </div>
  <div id="vault-pub-more-wrap" class="vault-more-wrap" hidden>
    <button type="button" id="vault-pub-more-btn" class="btn">load more</button>
  </div>
</div>
