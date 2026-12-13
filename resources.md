---
title: Resources
description: Curated papers, articles, repos, videos, and books synced from ludwigabap.com and my own vault
permalink: /resources.html
---

# Resources

<p class="vault-intro">
  A searchable index of papers, articles, repos, videos, and books — synced daily from
  <a href="https://ludwigabap.com" target="_blank" rel="noopener noreferrer">Ludwig's site</a>
  alongside my own saved links. You can also
  <a id="vault-pub-download" href="/api/public/vault.json" download="nirmit-resources.json">download the latest JSON</a>.
</p>

<div class="vault-pub-toolbar">
  <div class="vault-pub-search-row">
    <input type="search" id="vault-pub-search" class="archive-search" placeholder="search or ask ai..." autocomplete="off" />
    <button type="button" id="vault-pub-search-btn" class="vault-btn">search</button>
    <button type="button" id="vault-pub-ask-btn" class="vault-btn vault-btn--primary">ask ai</button>
  </div>
  <span id="vault-pub-ask-quota" class="vault-ask-quota"></span>
</div>

<div class="vault-pub-filters">
  <div class="filter-pills" id="vault-pub-kinds" role="tablist" aria-label="Filter resource kind" style="margin:0;">
    <button type="button" class="filter-pill is-active" data-kind="all">all</button>
    <button type="button" class="filter-pill" data-kind="paper">papers</button>
    <button type="button" class="filter-pill" data-kind="article">articles</button>
    <button type="button" class="filter-pill" data-kind="repo">repos</button>
    <button type="button" class="filter-pill" data-kind="video">videos</button>
    <button type="button" class="filter-pill" data-kind="book">books</button>
  </div>
  <div id="vault-pub-cat-picker"></div>
</div>

<div id="vault-pub-active-tag" class="vault-active-tag" hidden></div>

<div id="vault-pub-ask-panel" class="pbox pbox--window vault-ask-panel" hidden></div>

<div class="pbox pbox--window">
  <div class="pbox-header">
    <span class="pbox-title">
      <span class="pbox-pip" aria-hidden="true"></span>
      <span>index</span>
    </span>
    <span class="pbox-actions">
      <span class="pbox-meta" id="vault-pub-count">0 resources</span>
    </span>
  </div>
  <div id="vault-pub-list">
    <div class="log-empty">type keywords and press enter to search, or click ask ai for a curated reading list.</div>
  </div>
  <div id="vault-pub-more-wrap" class="vault-more-wrap" hidden>
    <button type="button" id="vault-pub-more-btn" class="vault-btn">load more</button>
  </div>
</div>
