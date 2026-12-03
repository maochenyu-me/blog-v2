<script setup lang="ts">
/**
 * 「关于我」双栏容器：左正文、右时间线（仅用于 content/about.md）。
 *
 * 用法：
 *   ::about-columns
 *   #left
 *   左栏内容……
 *
 *   #right
 *   右栏内容……
 *   ::
 *
 * 桌面 7:5 分栏，右栏带一条细分隔线；≤768px 随 about-row 一起退回单列堆叠。
 */
</script>

<template>
  <div class="about-columns">
    <div class="about-col-left">
      <slot name="left" />
    </div>
    <div class="about-col-right">
      <slot name="right" />
    </div>
  </div>
</template>

<style scoped>
.about-columns {
  display: grid;
  grid-template-columns: 7fr 5fr;
  gap: 2.5rem;
  margin-block: var(--paragraph-spacing);
}

.about-col-left,
.about-col-right {
  min-width: 0;
}

@media (max-width: 768px) {
  .about-columns {
    grid-template-columns: 1fr;
  }
}
</style>
