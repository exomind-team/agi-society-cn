// Content policy for the editor's editable region.
// This is deliberately a line-structure policy, not a Markdown renderer:
//  - real YAML frontmatter (document starts with ---) is rejected;
//  - a thematic break (---) in the body is allowed;
//  - raw HTML/Vue/module syntax is rejected;
//  - executable link schemes are rejected;
//  - everything else is stored as written and rendered by the safe preview.
const RAW_HTML = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^<>]*)?\/?>/;
const MODULE_LINE = /^\s*(?:import|export)\s/m;
const VUE_INTERPOLATION = /\{\{|\}\}/;
const EXECUTABLE_LINK = /\]\(\s*(?:javascript|data|vbscript)\s*:/i;
const CONTROL_CHARS = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;

function hasFrontmatter(text) {
  const lines = text.split("\n");
  if (lines[0] !== "---") return false;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === "---" || lines[i] === "...") return true;
  }
  return lines.length > 1;
}

export function validateEditableMarkdown(text) {
  if (typeof text !== "string") return "需要有效文字内容。";
  if (!text.trim()) return "正文不能为空。";
  if (CONTROL_CHARS.test(text)) return "正文包含不可见控制字符。";
  if (hasFrontmatter(text)) return "页面顶部的 frontmatter 需由维护者处理，不能在正文编辑器里修改。";
  if (VUE_INTERPOLATION.test(text)) return "正文不能包含 Vue 插值 {{ }}。";
  if (MODULE_LINE.test(text)) return "正文不能包含 import/export 模块语法。";
  if (RAW_HTML.test(text)) return "正文不能包含原始 HTML 标签；如需组件或页面结构，请交给维护者。";
  if (EXECUTABLE_LINK.test(text.replace(/[\t\r\n]/g, ''))) return "链接不能使用 javascript:/data:/vbscript: 协议。";
  return null;
}

export function isAllowedLinkTarget(url) {
  if (/[\x00-\x1f\x7f]/.test(url)) return false;
  const value = String(url || "").trim();
  if (!value) return false;
  if (/^(?:https?:|mailto:)/i.test(value)) return true;
  if (value.startsWith("#") || value.startsWith("/") || value.startsWith("./") || value.startsWith("../")) return true;
  // Relative Markdown targets (no scheme) are allowed.
  return !/^[a-z][a-z0-9+.-]*:/i.test(value);
}
