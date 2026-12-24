import { readFileSync, statSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'

const build = resolve(process.argv[2] ?? '.', '.next')
const context = {}
runInNewContext(readFileSync(join(build, 'server/app/(admin)/admin/[[...section]]/page_client-reference-manifest.js'), 'utf8'), context)
const manifest = Object.values(context.__RSC_MANIFEST)[0]
const workspace = Object.entries(manifest.clientModules).find(([name]) => name.includes('AdminWorkspace.tsx'))?.[1]
if (!workspace) throw new Error('Admin workspace entry missing')
const root = JSON.parse(readFileSync(join(build, 'build-manifest.json'), 'utf8')).rootMainFiles
const files = [...new Set([...root, ...workspace.chunks.filter(x => x.endsWith('.js'))].map(decodeURIComponent))]
const bytes = files.reduce((n, f) => n + statSync(join(build, f)).size, 0)
const gzipBytes = files.reduce((n, f) => n + gzipSync(readFileSync(join(build, f))).length, 0)
console.log(JSON.stringify({ files: files.length, bytes, gzipBytes }, null, 2))
