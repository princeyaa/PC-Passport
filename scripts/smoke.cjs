const { app } = require('electron')
const assert = require('node:assert/strict')
const { mkdir, writeFile } = require('node:fs/promises')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

module.exports = async function smoke(win, pdf) {
  const wc = win.webContents
  const run = code => wc.executeJavaScript(code)
  const click = id => run(`document.querySelector('[data-do="${id}"]').click()`)
  const capture = async name => {
    await pause(350)
    const img = await wc.capturePage()
    await writeFile('.local/' + name + '.png', img.toPNG())
  }
  await mkdir('.local', {recursive: true})
  await run('document.fonts.ready.then(() => true)')
  assert.equal(await run("document.querySelectorAll('.planned').length"), 10)
  if (await run('document.documentElement.lang !== "fr"')) await click('lang')
  await capture('welcome')
  await click('lang')
  await capture('welcome-en')
  await click('lang')
  const logo = await run(`(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const image = document.querySelector('.brand img')
    await image.decode()
    canvas.getContext('2d').drawImage(image, 0, 0, 256, 256)
    return canvas.toDataURL().split(',')[1]
  })()`)
  await writeFile('.local/brand.png', Buffer.from(logo, 'base64'))
  await click('guided')
  await run(`document.querySelector('[data-test="keyboard"]').click()`)
  assert.equal(await run("document.querySelectorAll('.guided-dialog[open]').length"), 1)
  await run("document.querySelector('.guided-skip').click()")
  await click('scan')
  await click('compare')
  await run("const form = document.querySelector('form'); form.elements.memory.value = '16'; form.requestSubmit()")
  for (let i = 0; i < 120; i++) {
    if (await run("!!document.querySelector('details')")) break
    await pause(250)
  }
  assert.equal(await run("document.querySelectorAll('details').length"), 11)
  await click('expand')
  await capture('results')
  await click('compare')
  await run("document.querySelector('form input').value=''; document.querySelector('form').requestSubmit()")
  await click('report')
  assert.equal(await run("document.querySelectorAll('.entry').length"), 18)
  await capture('passport')
  const bytes = await pdf()
  assert.equal(bytes.subarray(0,5).toString(), '%PDF-')
  assert.ok(bytes.length > 10000)
  await writeFile('.local/test.pdf', bytes)
  await click('lang')
  win.setSize(720,680)
  await capture('narrow')
  assert.equal(await run('document.documentElement.scrollWidth <= innerWidth'), true)
  console.log('Desktop inspection, guided dialog, listing, language and PDF passed')
  app.exit(0)
}
