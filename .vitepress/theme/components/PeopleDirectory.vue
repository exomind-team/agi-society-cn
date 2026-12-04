<script setup lang="ts">
import { withBase } from 'vitepress'
import { data } from './people.data'
</script>

<template>
  <div class="people-directory">
    <section v-for="group in data.groups" :key="group.label" :aria-labelledby="group.label">
      <h2 :id="group.label">{{ group.label }}</h2>
      <ul class="people-names">
        <li v-for="person in group.people" :key="person.name">
          <a v-if="person.href" :href="withBase(person.href)">
            {{ person.displayName }}<span v-if="person.displayName !== person.name">（{{ person.name }}）</span>
          </a>
          <span v-else>{{ person.name }}</span>
        </li>
      </ul>
    </section>
    <section v-if="data.otherPeople.length" aria-labelledby="other-people">
      <h2 id="other-people">其他已建档人物</h2>
      <p>可查阅的作者和会议报告人。此处建档不代表协会成员身份。</p>
      <ul class="people-names">
        <li v-for="person in data.otherPeople" :key="person.id"><a :href="withBase(person.href)">{{ person.name }}</a></li>
      </ul>
    </section>
  </div>
</template>
