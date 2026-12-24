---
title: Health
description: Sleep, recovery, nutrition, and active intake overview
permalink: /health.html
---

# Health

<p id="public-health-meta" class="health-submeta" style="margin:-6px 0 14px;font-family:Geist Mono,monospace;font-size:0.74rem;color:#756180;"></p>

<div class="archive-toolbar" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
  <div class="health-filter-row" id="public-health-tabs">
    <span class="health-filter-lbl">show:</span>
    <button type="button" class="health-filter-btn is-active" data-htab="all">all</button>
    <span class="health-filter-sep" aria-hidden="true">·</span>
    <button type="button" class="health-filter-btn" data-htab="sleep">sleep</button>
    <span class="health-filter-sep" aria-hidden="true">·</span>
    <button type="button" class="health-filter-btn" data-htab="heart">heart</button>
    <span class="health-filter-sep" aria-hidden="true">·</span>
    <button type="button" class="health-filter-btn" data-htab="activity">activity</button>
    <span class="health-filter-sep" aria-hidden="true">·</span>
    <button type="button" class="health-filter-btn" data-htab="intake">intake</button>
  </div>
  <div class="filter-pills" id="archive-meds-range" style="margin:0;">
    <button type="button" class="filter-pill" data-range="7">7d</button>
    <button type="button" class="filter-pill is-active" data-range="30">30d</button>
    <button type="button" class="filter-pill" data-range="90">90d</button>
  </div>
</div>

<div id="public-health-body">
  <div class="log-loading">loading health metrics...</div>
</div>

<div id="archive-meds-insights">
  <div class="log-loading">loading intake status...</div>
</div>
