---
title: Posts
description: All posts
permalink: /posts.html
---

# Posts

<ul class="post-list">
{% for post in collections.posts.pages %}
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
