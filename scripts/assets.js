import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'

const dest = 'src/ui/assets'
mkdirSync(dest, {recursive: true})
for (const name of ['manrope', 'inter']) {
  const root = 'node_modules/@fontsource-variable/' + name
  copyFileSync(root + '/files/' + name + '-latin-wght-normal.woff2', dest + '/' + name + '.woff2')
  copyFileSync(root + '/LICENSE', dest + '/' + name + '-LICENSE.txt')
}
const list = `scan-line clipboard-check book-open-check shield-check languages arrow-right check
circle-check circle-alert circle-help clock-3 download rotate-cw cpu memory-stick hard-drive gauge
battery-charging thermometer fan monitor wifi usb keyboard mouse-pointer-2 camera mic volume-2 laptop
chevron-down chevron-right list-checks info x scale file-text lock-keyhole loader-circle activity
fingerprint circuit-board search settings-2`.split(/\s+/)
const paths = Object.fromEntries(list.map(name => {
  const svg = readFileSync('node_modules/lucide-static/icons/' + name + '.svg', 'utf8')
  return [name, svg.split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()]
}))
writeFileSync(dest + '/icons.js', 'export const icons = ' + JSON.stringify(paths))
copyFileSync('node_modules/lucide-static/LICENSE', dest + '/lucide-LICENSE.txt')
