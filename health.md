---
title: Health
description: Sleep, recovery, nutrition, and active intake overview
permalink: /health.html
---

<div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:10px;">
  <h1 style="margin:0;">Health</h1>
  <div id="public-health-meta" style="font-family:Geist Mono,monospace;font-size:0.72rem;color:#756180;"></div>
</div>

<div class="archive-toolbar" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
  <div class="filter-pills" id="public-health-tabs" style="margin:0;">
    <button type="button" class="filter-pill is-active" data-htab="all">all</button>
    <button type="button" class="filter-pill" data-htab="sleep">sleep</button>
    <button type="button" class="filter-pill" data-htab="heart">heart</button>
    <button type="button" class="filter-pill" data-htab="intake">intake</button>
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
