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

<div class="vault-pub-toolbar">
  <div class="vault-pub-search-row">
    <div class="vault-input-wrap">
      <input type="text" id="vault-pub-search" class="archive-search" placeholder="search or ask ai..." autocomplete="off" />
      <button type="button" id="vault-pub-input-clear" class="vault-input-clear" aria-label="Clear search text" hidden>×</button>
    </div>
    <button type="button" id="vault-pub-search-btn" class="vault-btn">search</button>
    <button type="button" id="vault-pub-ask-btn" class="vault-btn vault-btn--primary"><span>ask ai</span><span id="vault-pub-ask-quota" class="vault-ask-quota"></span></button>
  </div>
</div>

<div class="vault-pub-filters">
  <div class="filter-pills" id="vault-pub-kinds" role="tablist" aria-label="Filter item kind" style="margin:0;">
    <button type="button" class="filter-pill is-active" data-kind="all">all</button>
    <button type="button" class="filter-pill" data-kind="paper">papers</button>
    <button type="button" class="filter-pill" data-kind="article">articles</button>
    <button type="button" class="filter-pill" data-kind="repo">repos</button>
    <button type="button" class="filter-pill" data-kind="video">videos</button>
    <button type="button" class="filter-pill" data-kind="book">books</button>
  </div>
</div>

<div id="vault-pub-active-tag" class="vault-active-tag" hidden></div>

<div id="vault-pub-ask-panel" class="pbox pbox--window vault-ask-panel" hidden></div>

<div class="pbox pbox--window">
  <div class="pbox-header">
    <span class="pbox-title">
      <span class="pbox-pip" aria-hidden="true"></span>
      <span id="vault-pub-box-title">library</span>
    </span>
    <span class="pbox-actions">
      <span class="pbox-meta" id="vault-pub-count">0 items</span>
      <button type="button" id="vault-pub-results-clear" class="vault-tag-clear" hidden>clear</button>
    </span>
  </div>
  <div id="vault-pub-list">
    <div class="log-empty">Press enter to search, or click ask ai to ask in plain language.</div>
  </div>
  <div id="vault-pub-more-wrap" class="vault-more-wrap" hidden>
    <button type="button" id="vault-pub-more-btn" class="vault-btn">load more</button>
  </div>
</div>
