<script setup lang="ts">
import { withBase } from 'vitepress'
import poster from '../../../content/conference/image/2026/2026年会.jpg'
import HomeNewsTeaser from './HomeNewsTeaser.vue'
</script>

<template>
  <div class="research-home association-home">
    <main>
      <header class="research-masthead">
        <div class="research-masthead-main">
          <img class="research-home-logo" :src="withBase('/logo.png')" alt="AGI 协会彩色标志" width="1058" height="1058" fetchpriority="high" />
          <div class="research-masthead-copy"><p class="research-brand">AGI Society CN</p><h1>中国通用人工智能协会</h1></div>
        </div>
        <p class="research-intro">会议记录、理论原文与开源实践</p>
      </header>
      <div class="research-layout">
        <section class="research-feature" aria-labelledby="feature-title">
          <div class="feature-copy">
            <p class="research-meta"><span class="research-kind">年会档案</span><time datetime="2026-07-18">2026 年 7 月 18–19 日</time></p>
            <h2 id="feature-title">第十一届年会：<br>报告、录像与议程</h2>
            <p><a :href="withBase('/wiki/people/wang-pei')">王培</a>的「符号如何获得含义」、<a :href="withBase('/research/aca')">人工认知生命</a>项目进展等报告，已按议程整理在年会档案中。可以先找感兴趣的题目，再看对应录像。</p>
            <a class="research-primary" :href="withBase('/conference/annual/2026')">阅读 2026 年会档案 <span aria-hidden="true">↗</span></a>
            <p class="research-note">武汉理工大学南湖校区 · 已举办<br>部分分论坛录像暂缺，完整议程与缺项说明保留在档案中。</p>
          </div>
          <a class="feature-poster" :href="withBase('/conference/annual/2026#年会海报')" aria-label="查看 2026 年会原始海报与议程"><img :src="poster" alt="第十一届中国通用人工智能年会原始海报" width="1086" height="1448" /></a>
        </section>

        <HomeNewsTeaser />
        <div class="home-body vp-doc"><slot /></div>
        <slot name="conference" />
      </div>
    </main>
    <footer class="research-bottom">
      <slot name="footer" />
    </footer>
  </div>
</template>
