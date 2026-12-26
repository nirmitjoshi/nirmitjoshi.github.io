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
  <p>I am Nirmit. I use this website to put down my thoughts on math, programming, low-level systems, and other things that interest me. You can read more about me <a href="/about.html">here</a>, or check my <a href="/health.html">health page</a>.</p>
  <div class="home-links">
    <a class="chip-link" href="https://x.com/nirmitjoshi_" target="_blank" rel="noopener noreferrer">
      <span>x / twitter</span>
      <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/></svg>
    </a>
    <a class="chip-link" href="https://github.com/nirmitjoshi" target="_blank" rel="noopener noreferrer">
      <span>github</span>
      <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/></svg>
    </a>
    <button type="button" class="chip-link" id="home-mail-link" aria-label="Copy email address">
      <span>mail</span>
      <svg class="ico ico--arrow" width="11" height="11" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><path d="M28 10v18H10V10h18m0-2H10a2 2 0 0 0-2 2v18a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2Z"/><path d="M4 18H2V4a2 2 0 0 1 2-2h14v2H4Z"/></svg>
    </button>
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
    <a class="post-list-link" href="{{ post.permalink }}">
      <div class="post-list-main">
        <span class="post-list-title">{{ post.title }}</span>
        {% if post.description %}<span class="post-desc">{{ post.description }}</span>{% endif %}
      </div>
      <span class="date">{{ post.published_date | date: "%d %b, %Y" }}</span>
    </a>
  </li>
{% endfor %}
</ul>

<p class="posts-more">
  <a class="inline-arrow-link" href="/posts.html">
    <span>see more</span>
    <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="18,5 15.88,7.12 23.26,14.5 4,14.5 4,17.5 23.26,17.5 15.88,24.88 18,27 29,16"/></svg>
  </a>
</p>

<div class="section-label">
  <span class="section-num">03</span>
  <span>now</span>
  <span class="section-rule" aria-hidden="true"></span>
</div>

<section class="bento-grid" aria-label="Live overview">
  <div class="pbox pbox--window bento-health-card">
    <div class="pbox-header">
      <span class="pbox-title">
        <span class="pbox-pip" aria-hidden="true"></span>
        <span>health</span>
      </span>
      <span class="pbox-actions">
        <a class="inline-ext-link" href="/health.html">
          <span>all</span>
          <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/></svg>
        </a>
      </span>
    </div>
    <div id="home-health-body" class="bento-health-body">
      <div class="state-loading">loading sleep and recovery...</div>
    </div>
    <div class="pbox-footer">
      <span class="pbox-footer-left">
        <span class="status-square" aria-hidden="true"></span>
        <span id="home-health-date">latest</span>
      </span>
      <span id="home-health-sub">sleep &amp; recovery</span>
    </div>
  </div>
  <div class="bento-side">
    <div class="pbox pbox--blush">
      <div class="pbox-header">
        <span class="pbox-title">
          <span class="pbox-pip pbox-pip--iris" aria-hidden="true"></span>
          <span>listening</span>
        </span>
        <span class="pbox-actions">
          <a class="inline-ext-link" id="music-profile-link" href="https://www.last.fm/user/nirmitjoshi" target="_blank" rel="noopener noreferrer">
            <span>last.fm</span>
            <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/></svg>
          </a>
        </span>
      </div>
      <div class="music-body" id="music-widget">
        <div class="music-main">
          <div class="music-cover-wrap" id="music-cover-wrap"></div>
          <div class="music-info">
            <div class="music-track-viewport" id="music-track-viewport">
              <a class="music-track" id="music-track" href="https://open.spotify.com" target="_blank" rel="noopener noreferrer">loading track...</a>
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
    <div class="pbox">
      <div class="pbox-header">
        <span class="pbox-title">
          <span class="pbox-pip pbox-pip--sage" aria-hidden="true"></span>
          <span id="intake-heading">intake · today</span>
        </span>
        <span class="pbox-actions">
          <a class="inline-ext-link" href="/health.html">
            <span>health</span>
            <svg class="ico ico--arrow" width="10" height="10" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/></svg>
          </a>
        </span>
      </div>
      <div class="chart-card-body intake-body" id="intake-body">
        <div class="chart-head" id="intake-head" aria-live="polite" data-def-eyebrow="now" data-def-val="-" data-def-sub="">
          <span class="chart-head-main">
            <span class="chart-head-val">-</span>
            <span class="chart-head-eyebrow">now</span>
          </span>
          <span class="chart-head-sub"></span>
        </div>
        <div id="intake-chart"></div>
        <div class="chart-legend" id="intake-legend"></div>
        <div id="intake-daily"></div>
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
