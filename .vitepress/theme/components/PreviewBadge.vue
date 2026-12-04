<script setup lang="ts">
import '../styles/community.css'
</script>

<template>
  <span class="preview-badge" title="独立开发预览；研究内容沿用公开资料">开发预览</span>
</template>

<style scoped>
.preview-badge {
  margin-left: 4px;
  padding: 2px 6px;
  border: 1px solid currentColor;
  border-radius: 4px;
  color: var(--site-evidence);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
}
@media (max-width: 539px) {
  :global(.VPNavBar .VPNavBarTitle .title:has(> .preview-badge)) {
    display: grid;
    grid-template-columns: auto 1fr;
    align-content: center;
    gap: 0 8px;
  }
  :global(.VPNavBar .VPNavBarTitle .title:has(> .preview-badge) .logo) { grid-row: 1 / 3; }
  .preview-badge { grid-column: 2; justify-self: start; margin: 0; }
}
</style>
