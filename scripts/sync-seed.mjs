// Copies the seed files from the Android repo (the single source) into public/seed/.
// Usage: npm run sync-seed -- <ref>   (a tag like v0.1.42, a commit, or main; default main)
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const ref = process.argv[2] ?? 'main'
if (!/^[\w.\-/]+$/.test(ref)) throw new Error(`Bad ref: ${ref}`)
const base = `https://raw.githubusercontent.com/itsmikefan/profit/${ref}/app/src/main/assets/seed/`
const files = {}
for (const name of ['program.json', 'templates.json', 'foods.json']) {
  const res = await fetch(base + name)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  const text = await res.text()
  JSON.parse(text) // refuse anything that isn't JSON
  await writeFile(new URL(`../public/seed/${name}`, import.meta.url), text)
  files[name] = createHash('sha256').update(text).digest('hex')
}
await writeFile(new URL('../public/seed/SOURCE.json', import.meta.url), JSON.stringify({ repo: 'itsmikefan/profit', ref, files }, null, 2) + '\n')
console.log(`Seed synced from ${ref}`)
