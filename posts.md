---
title: Posts
description: All posts
permalink: /posts.html
---

# Posts

<ul class="post-list">
{% for post in collections.posts.pages %}
  <li>
    <div class="post-list-main">
      <a href="{{ post.permalink }}">{{ post.title }}</a>
      {% if post.description %}<span class="post-desc">{{ post.description }}</span>{% endif %}
    </div>
    <span class="date">{{ post.published_date | date: "%d %b, %Y" }}</span>
  </li>
{% endfor %}
</ul>
