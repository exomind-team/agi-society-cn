// A small, dependency-free Markdown renderer for the editor preview.
// It returns an AST (never HTML strings). The UI builds DOM with text nodes,
// so untrusted content cannot execute scripts, Vue templates or raw HTML.
//
// Supported: ATX headings, paragraphs, unordered/ordered lists, blockquotes,
// fenced code, thematic breaks, inline code, strong, emphasis, links.
// Raw HTML is not supported and is shown as literal text.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorMarkdown = api;
})(globalThis, function () {
  'use strict';

  const ALLOWED_SCHEME = /^(?:https?:|mailto:)/i;
  const RELATIVE = /^(?:[/#]|\.{1,2}\/)/;

  function isSafeHref(href) {
    // Browsers discard ASCII tabs and newlines while parsing a URL.
    if (/[\x00-\x1f\x7f]/.test(href)) return false;
    const value = String(href || '').trim();
    if (!value) return false;
    if (ALLOWED_SCHEME.test(value)) return true;
    if (RELATIVE.test(value)) return true;
    return !/^[a-z][a-z0-9+.-]*:/i.test(value);
  }

  function inline(text) {
    const nodes = [];
    let i = 0;
    const src = String(text ?? '');
    let buffer = '';
    const flush = () => {
      if (buffer) { nodes.push({type: 'text', value: buffer}); buffer = ''; }
    };
    while (i < src.length) {
      const ch = src[i];
      if (ch === '`') {
        const end = src.indexOf('`', i + 1);
        if (end > i) { flush(); nodes.push({type: 'code', value: src.slice(i + 1, end)}); i = end + 1; continue; }
      }
      if (ch === '[') {
        const close = src.indexOf('](', i + 1);
        const end = close >= 0 ? src.indexOf(')', close + 2) : -1;
        if (close > i && end > close) {
          const label = src.slice(i + 1, close);
          const href = src.slice(close + 2, end);
          flush();
          nodes.push(isSafeHref(href)
            ? {type: 'link', href: href.trim(), children: inline(label)}
            : {type: 'text', value: src.slice(i, end + 1)});
          i = end + 1;
          continue;
        }
      }
      if (ch === '*' && src[i + 1] === '*') {
        const end = src.indexOf('**', i + 2);
        if (end > i + 1) { flush(); nodes.push({type: 'strong', children: inline(src.slice(i + 2, end))}); i = end + 2; continue; }
      }
      if (ch === '*') {
        const end = src.indexOf('*', i + 1);
        if (end > i) { flush(); nodes.push({type: 'emphasis', children: inline(src.slice(i + 1, end))}); i = end + 1; continue; }
      }
      buffer += ch;
      i++;
    }
    flush();
    return nodes;
  }

  function render(markdown) {
    const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;

    const isBlank = line => !line.trim();

    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) { i++; continue; }

      const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
      if (fence) {
        const marker = fence[1];
        const lang = fence[2] || '';
        i++;
        const code = [];
        while (i < lines.length && !new RegExp(`^\\s*${marker}\\s*$`).test(lines[i])) { code.push(lines[i]); i++; }
        if (i < lines.length) i++;
        blocks.push({type: 'codeblock', lang, value: code.join('\n')});
        continue;
      }

      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        blocks.push({type: 'heading', level: heading[1].length, children: inline(heading[2])});
        i++;
        continue;
      }

      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push({type: 'hr'});
        i++;
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const quote = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { quote.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        blocks.push({type: 'blockquote', children: render(quote.join('\n'))});
        continue;
      }

      const listMatch = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(line);
      if (listMatch) {
        const ordered = /^\d/.test(listMatch[1]);
        const items = [];
        while (i < lines.length) {
          const m = /^\s*([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
          if (!m || /^\d/.test(m[1]) !== ordered) break;
          items.push({type: 'listitem', children: inline(m[2])});
          i++;
        }
        blocks.push({type: 'list', ordered, items});
        continue;
      }

      const paragraph = [];
      while (i < lines.length && !isBlank(lines[i])
        && !/^\s*(?:#{1,6}\s|>|```|~~~|[-*+]\s|\d+[.)]\s)/.test(lines[i])
        && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i])) {
        paragraph.push(lines[i]);
        i++;
      }
      if (paragraph.length) blocks.push({type: 'paragraph', children: inline(paragraph.join('\n'))});
    }
    return blocks;
  }

  function plainText(blocks) {
    const out = [];
    const walk = nodes => nodes.forEach(node => {
      if (node.type === 'text' || node.type === 'code') out.push(node.value);
      else if (node.type === 'codeblock') out.push(node.value);
      else if (node.children) walk(node.children);
    });
    for (const block of blocks) {
      if (block.type === 'hr') out.push('———');
      else if (block.type === 'list') block.items.forEach(item => walk(item.children));
      else if (block.type === 'codeblock') out.push(block.value);
      else if (block.children) walk(block.children);
      out.push('\n');
    }
    return out.join('');
  }

  return {render, inline, isSafeHref, plainText};
});
