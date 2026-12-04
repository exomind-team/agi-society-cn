import { readFileSync } from 'node:fs'
import { readPeople } from '../../relations/index.mjs'

const rosterPath = 'content/about/team.md'
const groupNames = ['创办人', '专家组', '秘书组', '会员组']

export default {
  watch: ['../../../content/about/team.md', '../../../data/people-*.json'],
  load() {
    // Membership comes from the roster, not from being mentioned in a paper or agenda.
    const roster = readFileSync(rosterPath, 'utf8')
    const sourceGroups = [...roster.matchAll(/^\d+\. (创办人|专家组|秘书组|会员组)：(.+)$/gm)]
    if (sourceGroups.map(([, label]) => label).join() !== groupNames.join()) {
      throw new Error(`Review the member groups in ${rosterPath}`)
    }

    const profiles = readPeople()
    const memberNames = new Set<string>()
    const memberIds = new Set<string>()
    const groups = sourceGroups.map(([, label, entries]) => ({
      label,
      people: entries.split('、').map(raw => {
        const link = raw.match(/^\[\[([^|\]]+)(?:\|([^\]]+))?\]\]/)
        const name = (link ? (link[2] ?? link[1].replace(/^#/, '')) : raw).replace(/\_/g, '_').trim()
        if (!name || memberNames.has(name)) throw new Error(`Invalid or repeated member ${name} in ${rosterPath}`)
        memberNames.add(name)
        const matches = profiles.filter(profile => profile.name === name || profile.aliases.includes(name))
        if (matches.length > 1) throw new Error(`Ambiguous member profile for ${name} in ${rosterPath}`)
        const [profile] = matches
        if (profile && memberIds.has(profile.id)) throw new Error(`Repeated member identity ${profile.id} in ${rosterPath}`)
        if (profile) memberIds.add(profile.id)
        return { name, id: profile?.id, href: profile?.href, displayName: profile?.name ?? name }
      }),
    }))
    return { groups, otherPeople: profiles.filter(person => !memberIds.has(person.id)) }
  },
}
