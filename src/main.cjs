const { app, BrowserWindow, session, ipcMain, dialog } = require('electron')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const { writeFile } = require('node:fs/promises')
const { assess } = require('./core/scan.cjs')
const { collect } = require('./core/probes.cjs')
const { endurance, smartData } = require('./core/endurance.cjs')

const home = pathToFileURL(join(__dirname, 'ui/index.html')).href
const smoke = !app.isPackaged && process.argv.includes('--smoke-test')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-http-cache')

async function inspect() {
  const [data, smart] = await Promise.all([collect(), smartData().catch(() => [])])
  const result = assess(data)
  result.checks.splice(3, 0, endurance(data.diskLayout, smart))
  return { ...result, time: Date.now() }
}

app.whenReady().then(async () => {
  const ses = session.fromPartition('inspection')
  ses.webRequest.onBeforeRequest(({ url }, callback) => {
    callback({ cancel: !url.startsWith('file:') && !url.startsWith('blob:') })
  })
  const allow = (wc, permission) => wc?.getURL() === home && ['media', 'fullscreen'].includes(permission)
  ses.setPermissionCheckHandler(allow)
  ses.setPermissionRequestHandler((wc, permission, cb) => cb(allow(wc, permission)))

  const win = new BrowserWindow({
    icon: join(__dirname, 'ui/brand.png'), title: 'PC Passport', width: 1190, height: 850, minWidth: 700, minHeight: 570,
    show: !smoke, backgroundColor: '#f5f8fa', autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'), session: ses, sandbox: true,
      nodeIntegration: false, contextIsolation: true, webSecurity: true,
      additionalArguments: ['--pc-version=' + app.getVersion()]
    }
  })
  win.removeMenu()
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  const trusted = e => e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === home
  let running
  ipcMain.handle('inspect', e => {
    if (!trusted(e)) throw Error('Invalid view')
    running ??= inspect().finally(() => { running = null })
    return running
  })
  const pdf = () => win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, preferCSSPageSize: true })
  ipcMain.handle('save', async e => {
    if (!trusted(e)) throw Error('Invalid view')
    const choice = await dialog.showSaveDialog(win, {
      defaultPath: 'PC-Passport-' + new Date().toISOString().slice(0, 10) + '.pdf',
      filters: [{name: 'PDF', extensions: ['pdf']}], properties: ['showOverwriteConfirmation']
    })
    if (choice.canceled || !choice.filePath) return false
    if (!/\.pdf$/i.test(choice.filePath)) throw Error('Use .pdf')
    await writeFile(choice.filePath, await pdf())
    return true
  })
  await win.loadURL(home)
  if (smoke) await require('../scripts/smoke.cjs')(win, pdf)
}).catch(error => { console.error(error.message); app.exit(1) })
app.on('window-all-closed', () => app.quit())
