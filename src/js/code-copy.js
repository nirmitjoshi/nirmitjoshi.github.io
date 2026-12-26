import { icon } from '../shared/js/icons.js';

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text);
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } finally {
    ta.remove();
  }
  return Promise.resolve();
}

function initCodeCopy() {
  if (window.hljs && typeof window.hljs.highlightAll === 'function') {
    window.hljs.highlightAll();
  }

  const blocks = document.querySelectorAll('main pre');
  for (const pre of blocks) {
    if (pre.parentElement && pre.parentElement.classList.contains('code-block-wrap')) continue;
    const wrap = document.createElement('div');
    wrap.className = 'code-block-wrap';
    pre.parentNode.insertBefore(wrap, pre);
    wrap.appendChild(pre);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'code-copy-btn';
    btn.setAttribute('aria-label', 'Copy code');
    btn.innerHTML = icon('copy', 14);

    let timer = 0;
    btn.addEventListener('click', () => {
      const code = pre.querySelector('code');
      const text = (code ? code.textContent : pre.textContent) || '';
      copyText(text).then(() => {
        btn.innerHTML = icon('checkmark', 14);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          btn.innerHTML = icon('copy', 14);
          timer = 0;
        }, 1600);
      }).catch(() => {});
    });

    wrap.appendChild(btn);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCodeCopy);
} else {
  initCodeCopy();
}
