---
title: Home
description: nirmit's blog
permalink: /
---

<div class="section-label">
  <span class="section-num">01</span>
  <span>about</span>
  <span class="section-rule" aria-hidden="true"></span>
</div>

<section class="home-intro">
  <p>I am Nirmit. I use this website to put down my thoughts on math, programming, low-level systems, and other things that interest me. You can read more about me <a href="/about.html">here</a>, or look at my live sleep, recovery, and intake log <a href="/health.html">here</a>.</p>
  <div class="home-links">
    <a class="chip-link" href="https://x.com/nirmitjoshi_" target="_blank" rel="noopener noreferrer">
      <span>X / Twitter</span>
      <svg class="arrow-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
    </a>
    <a class="chip-link" href="https://github.com/nirmitjoshi" target="_blank" rel="noopener noreferrer">
      <span>GitHub</span>
      <svg class="arrow-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
    </a>
    <a class="chip-link" href="">
      <span>Mail</span>
      <svg class="arrow-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
    </a>
  </div>
</section>

<div class="section-label">
  <span class="section-num">02</span>
  <span>writing</span>
  <span class="section-rule" aria-hidden="true"></span>
</div>

<ul class="post-list">
{% for post in collections.posts.pages limit:3 %}
  <li>
    <div class="post-list-main">
      <a href="{{ post.permalink }}">{{ post.title }}</a>
      {% if post.description %}<span class="post-desc">{{ post.description }}</span>{% endif %}
    </div>
    <span class="date">{{ post.published_date | date: "%d %b, %Y" }}</span>
  </li>
{% endfor %}
</ul>

<p class="posts-more">
  <a class="inline-arrow-link" href="/posts.html">
    <span>see more</span>
    <svg class="arrow-icon" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M1.5 6H10M6.5 2.5L10 6L6.5 9.5"/></svg>
  </a>
</p>

<div class="section-label">
  <span class="section-num">03</span>
  <span>now</span>
  <span class="section-rule" aria-hidden="true"></span>
</div>

<section class="bento-grid" aria-label="Live overview">
  <div class="pbox pbox--window" style="display:flex;flex-direction:column;">
    <div class="pbox-header">
      <span class="pbox-title">
        <span class="pbox-pip" aria-hidden="true"></span>
        <span>body &amp; sleep</span>
      </span>
      <span class="pbox-actions" style="display:inline-flex;align-items:center;gap:10px;">
        <span class="pbox-meta" id="home-health-sync">awaiting sync</span>
        <a class="music-ext-link" href="/health.html">
          <span>graphs</span>
          <svg class="arrow-icon arrow-icon--sm" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
        </a>
      </span>
    </div>
    <div id="home-health-body" style="padding:14px;flex:1;">
      <div class="log-loading">loading sleep and recovery...</div>
    </div>
    <div class="pbox-footer">
      <span class="pbox-footer-left">
        <span class="status-square" aria-hidden="true"></span>
        <span id="home-health-date">latest</span>
      </span>
      <span style="display:inline-flex;align-items:center;gap:6px;">
        <span id="home-health-note"></span>
        <span id="home-health-info" title="Tracked with WHOOP 4.0" style="display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;border:1px solid var(--border-soft);font-family:var(--font-mono);font-size:0.56rem;line-height:1;color:var(--rp-muted);cursor:help;">i</span>
      </span>
    </div>
  </div>
  <div class="bento-side">
    <div class="pbox pbox--blush music-box">
      <div class="pbox-header">
        <span class="pbox-title">
          <span class="pbox-pip pbox-pip--plus" aria-hidden="true">+</span>
          <span>listening</span>
        </span>
        <span class="pbox-actions">
          <a class="music-ext-link" id="music-profile-link" href="https://last.fm/user/nirmitjoshi" target="_blank" rel="noopener noreferrer">
            <span>last.fm</span>
            <svg class="arrow-icon arrow-icon--sm" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
          </a>
        </span>
      </div>
      <div class="music-body" id="music-widget">
        <div class="music-main">
          <div class="music-cover-wrap" id="music-cover-wrap"></div>
          <div class="music-info">
            <div class="music-track-viewport" id="music-track-viewport">
              <a class="music-track" id="music-track" href="https://open.spotify.com" target="_blank" rel="noopener noreferrer">Loading track...</a>
            </div>
            <div class="music-artist" id="music-artist">-</div>
            <div class="music-album" id="music-album"></div>
          </div>
        </div>
        <div class="music-status-row">
          <span class="music-state" id="music-state">
            <span class="eq-bars" aria-hidden="true">
              <span></span><span></span><span></span><span></span>
            </span>
            <span id="music-state-text">connecting...</span>
          </span>
          <span id="music-time"></span>
        </div>
      </div>
    </div>
    <div class="pbox pbox--telemetry intake-box">
      <div class="pbox-header">
        <span class="pbox-title">
          <span class="pbox-pip pbox-pip--square" aria-hidden="true"></span>
          <span id="intake-heading">intake · today</span>
        </span>
        <span class="pbox-actions">
          <a class="music-ext-link" href="/health.html">
            <span>history</span>
            <svg class="arrow-icon arrow-icon--sm" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M2.5 9.5L9.5 2.5M4 2.5H9.5V8"/></svg>
          </a>
        </span>
      </div>
      <div class="intake-body">
        <div class="intake-chart-wrap" id="intake-chart"></div>
        <div class="intake-legend" id="intake-legend"></div>
        <div class="intake-readout" id="intake-readout">
          <span>inspect timeline</span>
          <span>-</span>
        </div>
      </div>
      <div class="pbox-footer">
        <span class="pbox-footer-left">
          <span class="status-square status-square--iris" aria-hidden="true"></span>
          <span id="intake-stat-left">-</span>
        </span>
        <span id="intake-stat-right">-</span>
      </div>
    </div>
  </div>
</section>
