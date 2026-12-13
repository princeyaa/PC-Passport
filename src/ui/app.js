import { icons } from './assets/icons.js'
import { guided, startGuided } from './guided.js'
import { compare, escapeText as esc, summarize } from './model.js'

const $ = selector => document.querySelector(selector)
const main = $('main')
const modal = $('#options')
const api = window.passport
let lang = navigator.language.startsWith('fr') ? 'fr' : 'en'
let page = 'scan'
let result, scanning = false, saving = false, failed = false
let claims = {}
const observations = new Map()
const t = (fr, en) => lang === 'fr' ? fr : en
const local = pair => esc(t(...pair))
const icon = name => `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24">${icons[name] || icons.activity}</svg>`
const brand = '<span class="brand"><img width="38" height="38" src="./brand.svg" alt="">PC Passport</span>'
const planned = [
  ['cpu','Processeur','Processor','Cœurs, fréquences, caches et calcul','Cores, clocks, caches and arithmetic'],
  ['memory-stick','Mémoire vive','Memory','Capacité et échantillon de RAM','Capacity and RAM sample'],
  ['hard-drive','Stockage','Storage','Disques, capacité et état signalé','Drives, capacity and reported health'],
  ['gauge','Endurance des SSD','SSD endurance','Usure et alertes du contrôleur','Wear and controller warnings'],
  ['battery-charging','Batterie','Battery','Capacité restante à pleine charge','Remaining full charge capacity'],
  ['thermometer','Températures','Temperatures','Capteurs accessibles','Available sensors'],
  ['fan','Ventilation','Cooling','Rotation des ventilateurs','Fan speeds'],
  ['monitor','Carte graphique','Graphics','Modèle et résolution active','Model and current resolution'],
  ['wifi','Réseau','Network','État des interfaces locales','Local interface status'],
  ['usb','Périphériques USB','USB devices','Détection par le système','System enumeration']
].map(([icon, fr, en, a, b]) => ({icon, title:[fr,en], detail:[a,b]}))

const labels = () => ({
  pass: t('Vérifié','Verified'), issue: t('Alerte','Alert'), unknown: t('Non vérifié','Unverified')
})
const symbols = {pass:'circle-check', issue:'circle-alert', unknown:'circle-help'}
const badge = status => `<span class="badge ${status}">${icon(symbols[status])}${labels()[status]}</span>`
const button = (action, name, text, cls = 'primary') =>
  `<button type="button" class="btn ${cls}" data-do="${action}">${icon(name)}${text}</button>`
const links = () => [
  ['scan', 'scan-line', t('Diagnostic','Diagnostics')],
  ['guided', 'clipboard-check', t('Tests guidés','Guided tests')],
  ['report', 'book-open-check', t('Passeport','Passport')]
]

function header() {
  $('body > header').innerHTML = `<div class="bar">${brand}
    <nav>${links().map(([id, sym, title]) => `<button data-do="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(sym)}${title}</button>`).join('')}</nav>
    <div class="utility">${button('privacy','shield-check', t('Hors ligne','Offline'),'quiet')}
      ${button('lang','languages',lang === 'fr' ? 'EN' : 'FR','outline')}</div>
  </div>`
}

function plural(status, n) {
  if (status === 'issue') return t(n > 1 ? 'Alertes' : 'Alerte', n === 1 ? 'Alert' : 'Alerts')
  return labels()[status] + (lang === 'fr' && n > 1 ? 's' : '')
}
function counts(checks) {
  const n = summarize(checks)
  return `<div class="counts">${['pass','issue','unknown'].map(s =>
    `<div class="${s}">${icon(symbols[s])}<b>${n[s]}</b> ${plural(s, n[s])}</div>`).join('')}</div>`
}

function facts(check) {
  return check.facts?.length ? `<dl>${check.facts.map(f =>
    `<div><dt>${local(f.label)}</dt><dd>${esc(f.value)}</dd></div>`).join('')}</dl>` : ''
}

function advice(check) {
  return check.recommendation && t(...check.recommendation)
    ? `<p class="advice">${icon('info')}${local(check.recommendation)}</p>` : ''
}

function row(check) {
  const content = `<span class="tile">${icon(check.icon)}</span><div class="row-body">
    <strong>${local(check.title)}</strong><p>${local(check.detail)}</p></div>`
  if (!check.status) return `<div class="planned">${content}</div>`
  return `<details class="row" data-id="${check.id}"><summary>${content}
    ${badge(check.status)}${icon('chevron-down')}</summary>
    <div class="extra">${facts(check)}${advice(check)}</div></details>`
}

function model() {
  const { manufacturer, model, os, arch } = result.device
  const name = model?.toLowerCase().startsWith(manufacturer?.toLowerCase()) ? model : [manufacturer,model].filter(Boolean).join(' ')
  return `<h2>${esc(name || t('Cet ordinateur','This computer'))}</h2>
    <p>${esc([os, arch, new Date(result.time).toLocaleString(lang)].filter(Boolean).join(' · '))}</p>`
}
const compareBtn = () => button('compare','scale', t('Comparer à une annonce','Compare with listing'),'outline')
const startBtn = () => button('start','scan-line', t('Lancer le diagnostic','Run diagnostics'))
const passportBtn = () => button('report','book-open-check',t('Voir le passeport','View passport'))
const guidedBtn = () => button('guided','clipboard-check',t('Tests guidés','Guided tests'),'outline')
function diagnostic() {
  const ready = result && !scanning
  const checks = ready ? [...compare(result.checks,claims), ...result.checks] : planned
  const explanation = t('Vérifiez les composants de cet ordinateur et repérez les points à contrôler avant l’achat.','Check this computer’s components and see what needs attention before you buy.')
  const scanText = t('Lecture des capteurs et vérification des composants…','Reading sensors and checking components…')
  const intro = `<h1>${scanning ? t('Diagnostic en cours','Running diagnostics') : t('Diagnostic de l’ordinateur','Computer diagnostics')}</h1>
    <p>${scanning ? scanText : explanation}</p>
    ${scanning ? '<progress></progress>' : `<div class="actions">${startBtn()}${compareBtn()}</div>
    <small>${icon('lock-keyhole')}${t('Sans connexion, sans modification de vos fichiers.','Works offline and leaves your files untouched.')}</small>`}`
  const done = ready ? `<div class="section-head"><h1>${t('Résultats du diagnostic','Diagnostic results')}</h1>
      ${button('start','rotate-cw',t('Relancer','Run again'),'outline')}</div>
    <section class="device">${model()}${counts(checks)}
    <div class="actions">${passportBtn()}${guidedBtn()}${compareBtn()}</div></section>` : ''
  return `${failed ? `<p role="alert">${t('Diagnostic interrompu. Réessayez. Les résultats précédents, s’il y en a, sont conservés.','Scan interrupted. Try again. Previous results, if any, were kept.')}</p>` : ''}
    ${ready ? done : `<section class="hero"><div>${intro}</div><img src="./laptop.svg" alt=""></section>`}
    <div class="section-head"><h2>${t('Contrôles automatiques','Automatic checks')} <span class="counter">${checks.length}</span></h2>
      ${ready ? button('expand','chevron-down',t('Tout afficher','Show details'),'quiet') : guidedBtn()}</div>
    <section class="sheet ${ready ? '' : 'columns'}">${checks.map(row).join('')}</section>`
}

function guidedChecks() {
  return guided.map(c => ({ ...c, ...(observations.get(c.id) ?? {
    status:'unknown', detail:['Test non réalisé.','Test not performed.'], recommendation:c.description
  }) }))
}

function testsPage() {
  return `<div class="section-head"><h1>${t('Tests guidés','Guided tests')}</h1>${passportBtn()}</div>
    <p>${t('Choisissez un test et indiquez ce que vous observez. Les tests ignorés restent non vérifiés.',
    'Pick a test and record what you observe. Skipped tests remain unverified.')}</p>
    <section class="sheet columns interactive">${guided.map(c => {
      const seen = observations.get(c.id)
      return `<button data-test="${c.id}"><span class="tile">${icon(c.icon)}</span>
        <span class="row-body"><strong>${local(c.title)}</strong><span>${local(seen?.detail || c.description)}</span></span>
        ${seen ? badge(seen.status) : ''}${icon('chevron-right')}</button>`
    }).join('')}</section>`
}

function report() {
  if (!result || scanning) return `<section class="device"><h1>${t('Passeport de l’ordinateur','Computer passport')}</h1>
    <p>${t('Lancez le diagnostic pour identifier la machine. Vos tests guidés seront inclus.','Run diagnostics to identify this computer. Your guided tests will be included.')}</p>
    <div class="actions">${scanning ? '<progress></progress>' : startBtn()}</div></section>`
  const groups = [
    [t('Comparaison avec l’annonce','Listing comparison'), compare(result.checks, claims)],
    [t('Contrôles automatiques','Automatic checks'), result.checks],
    [t('Observations de l’utilisateur','User observations'), guidedChecks()]
  ]
  const all = groups.flatMap(g => g[1])
  const issues = all.filter(c => c.status === 'issue')
  return `<div class="section-head controls"><h1>${t('Passeport de l’ordinateur','Computer passport')}</h1>
    ${button('pdf','download',t('Exporter en PDF','Export PDF'))}</div>
    <article class="passport">
      <div class="section-head">${brand}<span>v${esc(api.version)}</span></div>
      ${model()}${counts(all)}
      <p>${t('Chaque résultat concerne uniquement le contrôle décrit. Les mentions « Non vérifié » incluent les données indisponibles. Ce rapport local ne certifie ni l’identité ni la durée de vie de la machine.',
      'Each result covers only the check described. Unverified includes unavailable readings. This local report does not certify identity or predict service life.')}</p>
      ${issues.length ? `<section class="warnings"><h3>${t('À examiner en priorité','Review first')}</h3>
        ${issues.map(c => `<p><b>${local(c.title)}</b> — ${local(c.detail)}</p>`).join('')}</section>` : ''}
      ${groups.filter(g => g[1].length).map(([name, checks]) => `<h3>${name}</h3>
        ${checks.map(c => `<section class="entry"><div class="section-head">
        <strong>${icon(c.icon)}${local(c.title)}</strong>${badge(c.status)}</div>
        <p>${local(c.detail)}</p>${facts(c)}${advice(c)}</section>`).join('')}`).join('')}
    </article>`
}

function render() {
  document.documentElement.lang = lang
  header()
  main.innerHTML = ({scan:diagnostic, guided:testsPage, report})[page]()
  $('body > header').inert = main.inert = saving
}
function notice(text) {
  $('#message').textContent = text
  clearTimeout(notice.timer)
  notice.timer = setTimeout(() => { $('#message').textContent = '' }, 5000)
}
function go(id) {
  page = id
  render()
  window.scrollTo(0,0)
}
async function run() {
  if (scanning) return
  scanning = true
  failed = false
  go('scan')
  try {
    result = await api.inspect()
  } catch {
    failed = true
  } finally {
    scanning = false
    render()
    notice(failed ? t('Échec du diagnostic','Scan failed') : t('Diagnostic terminé','Diagnostics complete'))
  }
}

function options(compareMode) {
  const title = compareMode ? t('Comparer à une annonce','Compare with listing') : t('Mode hors ligne','Offline mode')
  const field = (name, label) => `<label>${label}<input type="number" name="${name}" min="0.1" step="any" max="1000000" value="${claims[name] || ''}"></label>`
  modal.innerHTML = `<div class="section-head"><h2 id="modal-title">${title}</h2>
    <button data-do="close" aria-label="${t('Fermer','Close')}">${icon('x')}</button></div>
    ${compareMode ? `<form><p>${t('Saisissez les capacités promises. Laissez les cases sans information vides.','Enter advertised capacities. Leave unknown fields blank.')}</p>
    ${field('memory',t('RAM annoncée (Gio)','Listed RAM (GiB)'))}
    ${field('storage',t('Plus grand disque interne (Go)','Largest internal drive (GB)'))}
    <p>${t('Le rapport indique les écarts de plus de 10 % pour la RAM et de 2 % pour le disque.','The report flags shortfalls over 10% for RAM and 2% for storage.')}</p>
    <button class="btn primary">${result || scanning ? t('Appliquer','Apply') : t('Lancer le diagnostic','Run diagnostics')}</button></form>`
    : `<p>${t('Le diagnostic fonctionne sur cet ordinateur. Aucun compte ni envoi en ligne. Les résultats disparaissent à la fermeture, sauf le PDF que vous choisissez d’enregistrer.',
    'Checks run on this computer. No account or uploads. Results disappear on exit except for PDFs you choose to save.')}</p>
    <p>${t('La webcam et le microphone s’activent uniquement pendant leurs tests, sur demande. Aucun enregistrement. Relisez le PDF avant de le partager.',
    'Camera and microphone activate only on request during their tests. No recordings. Review the PDF before sharing.')}</p>`}`
  modal.setAttribute('aria-labelledby','modal-title')
  modal.showModal()
}
modal.addEventListener('submit', e => {
  e.preventDefault()
  claims = Object.fromEntries([...new FormData(e.target)].map(([k,v]) => [k,Number(v)]))
  modal.close()
  if (result || scanning) go('scan')
  else run()
})

document.addEventListener('click', async event => {
  const control = event.target.closest('button[data-do],button[data-test]')
  if (!control || saving) return
  const { do:action, test } = control.dataset
  if (test) return startGuided(test,lang,value => {
    observations.set(test,value)
    render()
    $('[data-test="' + test + '"]').focus()
  })
  if (['scan','guided','report'].includes(action)) return go(action)
  switch (action) {
    case 'start': return run()
    case 'lang': lang = lang === 'fr' ? 'en' : 'fr'; render(); break
    case 'privacy': case 'compare': return options(action === 'compare')
    case 'close': return modal.close()
    case 'expand': {
      const open = !!$('details:not([open])')
      document.querySelectorAll('details').forEach(d => { d.open = open })
      control.innerHTML = icon('chevron-down') + (open ? t('Tout réduire','Collapse all') : t('Tout afficher','Show details'))
      break
    }
    case 'pdf':
      saving = true
      render()
      try {
        await document.fonts.ready
        if (await api.save()) notice(t('PDF enregistré','PDF saved'))
      } catch { notice(t('Échec de l’export. Choisissez un fichier .pdf accessible.','Export failed. Choose a writable .pdf file.')) }
      finally { saving = false; render() }
  }
})
render()
