import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, basename, resolve } from 'node:path'
import { createHash } from 'node:crypto'

const {platform,arch} = process
const pkg = JSON.parse(readFileSync('package.json'))
const version = pkg.devDependencies.electron
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const zip = `electron-v${version}-${platform}-${arch}.zip`
let electronZipDir
if (existsSync(join('.local',zip))) {
  const checksums = JSON.parse(readFileSync('node_modules/electron/checksums.json'))
  if (hash(join('.local',zip)) !== checksums[zip]) throw Error('Electron checksum mismatch')
  electronZipDir = resolve('.local')
}

// Only application code, local presentation assets and the single runtime dependency.
mkdirSync('build', {recursive:true})
const stage = mkdtempSync('build/stage-')
for (const path of ['package.json','src','LICENSE','node_modules/systeminformation']) {
  cpSync(path, join(stage, path), { recursive:true })
}
const [folder] = await packager({
  dir: resolve(stage), out: resolve('dist'), name: pkg.productName, appVersion: pkg.version,
  appBundleId: 'io.github.princeyaa.pcpassport', appCopyright: 'Copyright 2026 Amadou Ongoïba',
  electronVersion: version, electronZipDir, platform, arch, overwrite: true, prune: false,
  icon: resolve('docs/brand'), usageDescription: {
    Camera: 'Show a local camera preview during the guided camera test.',
    Microphone: 'Show sound levels during the guided microphone test.'
  }
})

const name = `PC-Passport-${pkg.version}-${platform}-${arch}`
const file = name + (platform === 'linux' ? '.tar.gz' : '.zip')
const path = resolve('dist', file)
if (platform === 'darwin') {
  const bundle = join(folder,'PC Passport.app')
  execFileSync('codesign',['--force','--deep','--sign','-',bundle])
  execFileSync('codesign',['--verify','--deep',bundle])
  execFileSync('ditto',['-c','-k','--keepParent',bundle,path])
} else {
  execFileSync('tar',[platform === 'win32' ? '-acf' : '-czf',path,'-C','dist',basename(folder)])
}
writeFileSync(path + '.sha256', hash(path) + '  ' + file + '\n')
console.log(path)
