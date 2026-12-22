// Builds the illustrative 3D massing model with Sculta (npx sculta-3d, GPL tool; only its output is shipped).
// Usage: npm run model:build
import { execFileSync } from 'node:child_process'
import { readFileSync, mkdirSync } from 'node:fs'

const src = 'models/ndertesa.sculta'
mkdirSync('public/models', { recursive: true })
const out = execFileSync(
  'npx',
  ['-y', '-p', 'sculta-3d@0.4.7', 'sculta', 'eval', '--strict', '--scene',
    '--out', 'public/models/ndertesa.glb',
    '--render', 'models/ndertesa-preview.png', '--size', '1200', '--view', 'iso'],
  { input: readFileSync(src), encoding: 'utf8' },
)
console.log(out.split('\n')[0])
