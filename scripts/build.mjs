#!/usr/bin/env node
/**
 * Build the publishable artifact: `src/*.js` → `lib/*.js`.
 *
 * The package ships plain ESM with no runtime dependencies, so "building" means
 * producing the shipped files and proving they parse with the running Node
 * (the same check `node --check` performs) before anything is committed.
 */
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const ENTRIES = ['index.js', 'client.js']

const built = []
await rm(join(ROOT, 'lib'), { recursive: true, force: true })
await mkdir(join(ROOT, 'lib'), { recursive: true })

for (const entry of ENTRIES) {
  const source = await readFile(join(ROOT, 'src', entry), 'utf8')
  if (!source.trim().endsWith('}') && !/export /.test(source) && !/__ModuleLoader__/.test(source)) {
    throw new Error(`src/${entry} does not look like a module`)
  }
  const target = join(ROOT, 'lib', entry)
  await writeFile(target, source, 'utf8')
  built.push(join('lib', entry))
}

for (const entry of built) {
  execFileSync(process.execPath, ['--check', join(ROOT, entry)], { stdio: 'inherit' })
}

for (const entry of built) {
  const text = await readFile(join(ROOT, entry), 'utf8')
  console.log(`built: ${entry} (${Buffer.byteLength(text)} bytes)`)
}
