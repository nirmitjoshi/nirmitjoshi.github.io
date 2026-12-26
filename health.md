---
title: Health
description: Sleep, recovery, activity, and active intake overview
permalink: /health.html
---

# Health

<p id="public-health-meta" class="health-submeta"></p>

<div class="archive-toolbar">
  <div class="filter-strip" id="public-health-tabs">
    <span>show:</span>
    <button type="button" class="filter-inline-btn is-active" data-htab="all" aria-pressed="true">all</button>
    <span class="filter-sep" aria-hidden="true">·</span>
    <button type="button" class="filter-inline-btn" data-htab="sleep" aria-pressed="false">sleep</button>
    <span class="filter-sep" aria-hidden="true">·</span>
    <button type="button" class="filter-inline-btn" data-htab="heart" aria-pressed="false">heart</button>
    <span class="filter-sep" aria-hidden="true">·</span>
    <button type="button" class="filter-inline-btn" data-htab="activity" aria-pressed="false">activity</button>
    <span class="filter-sep" aria-hidden="true">·</span>
    <button type="button" class="filter-inline-btn" data-htab="intake" aria-pressed="false">intake</button>
  </div>
  <div class="seg-control" id="public-health-range" role="group" aria-label="Date range">
    <button type="button" class="seg-btn" data-range="7" aria-pressed="false">7d</button>
    <button type="button" class="seg-btn is-active" data-range="30" aria-pressed="true">30d</button>
    <button type="button" class="seg-btn" data-range="90" aria-pressed="false">90d</button>
  </div>
</div>

<div id="public-health-body">
  <div class="state-loading">loading health metrics...</div>
</div>
