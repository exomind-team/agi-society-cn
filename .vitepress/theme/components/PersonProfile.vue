<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import profiles from '../../../data/people-profiles.json'
import identities from '../../../data/people-identities.json'
import PeopleProfiles from './PeopleProfiles.vue'
const { frontmatter } = useData()
const person = computed(() => [...profiles, ...identities].find(p => p.id === frontmatter.value.personId))
const hasProfile = computed(() => profiles.some(p => p.id === frontmatter.value.personId))
</script>
<template>
  <div v-if="person">
    <nav class="person-continuation" aria-label="相关目录">
      <a :href="withBase('/wiki/people/')">人物目录</a>
      <a :href="withBase('/wiki/papers/')">论文条目</a>
    </nav>
    <PeopleProfiles v-if="hasProfile" :person-id="person.id" />
    <p v-else>{{ person.summary }}</p>
  </div>
</template>
