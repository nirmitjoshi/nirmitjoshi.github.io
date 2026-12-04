---
title: Logs
description: All personal notes and book quotes
permalink: /logs.html
---

# Logs

<div class="archive-toolbar">
  <input type="search" id="archive-logs-search" class="archive-search" placeholder="search" autocomplete="off" />
  <div id="archive-logs-month-picker"></div>
</div>

<div class="filter-pills" id="archive-logs-pills" role="tablist" aria-label="Filter log type">
  <button type="button" class="filter-pill is-active" data-filter="all">all</button>
  <button type="button" class="filter-pill" data-filter="quotes">quotes</button>
  <button type="button" class="filter-pill" data-filter="notes">notes</button>
</div>

<div class="pbox pbox--window">
  <div class="pbox-header">
    <span class="pbox-title">
      <span class="pbox-pip" aria-hidden="true"></span>
      <span>archive</span>
    </span>
    <span class="pbox-actions">
      <span class="pbox-meta" id="archive-logs-count">0 entries</span>
    </span>
  </div>
  <div id="archive-logs-list">
    <div class="log-loading">loading logs...</div>
  </div>
</div>
