// Interactive checks are observations by the operator, never device attestations.
// Only the bilingual summaries below leave the dialog.
const checks = [
  {
    id: 'screen', icon: 'monitor', title: ['Écran', 'Display'],
    description: ['Repérez les pixels bloqués et les taches.', 'Look for stuck pixels and uneven patches.'],
    pass: ['Aucun défaut visible sur les cinq couleurs.', 'No visible defects across five colors.'],
    issue: ['Défaut d’affichage signalé.', 'Display problem reported.'],
    advice: ['Comparez avec un écran externe et demandez un devis pour la dalle.', 'Compare with an external display and get a panel repair estimate.'],
    run: screenTest
  },
  {
    id: 'keyboard', icon: 'keyboard', title: ['Clavier', 'Keyboard'],
    description: ['Vérifiez la réponse de chaque touche.', 'Check how each key responds.'],
    pass: ['Les touches essayées répondent.', 'The keys tried responded.'],
    issue: ['Problème signalé sur le clavier.', 'Keyboard problem reported.'],
    advice: ['Vérifiez la disposition du clavier dans le système et comparez avec un clavier externe.', 'Check the system keyboard layout and compare with an external keyboard.'],
    run: keyboardTest
  },
  {
    id: 'pointer', icon: 'mouse-pointer-2', title: ['Pavé tactile et souris', 'Trackpad and mouse'],
    description: ['Essayez le déplacement, les clics et le défilement.', 'Try movement, clicks and scrolling.'],
    pass: ['Déplacement, clics et défilement confirmés.', 'Movement, clicks and scrolling confirmed.'],
    issue: ['Problème signalé avec le dispositif de pointage.', 'Pointing device problem reported.'],
    advice: ['Vérifiez les réglages des gestes et réessayez avec une autre souris.', 'Check gesture settings and try another mouse.'],
    run: pointerTest
  },
  {
    id: 'camera', icon: 'camera', title: ['Webcam', 'Camera'],
    description: ['Contrôlez la netteté et la fluidité de l’image.', 'Review image clarity and motion.'],
    pass: ['Aperçu vidéo jugé satisfaisant.', 'Camera preview judged satisfactory.'],
    issue: ['Problème d’image signalé.', 'Camera image problem reported.'],
    advice: ['Contrôlez le cache de la caméra et les autorisations, puis réessayez en pleine lumière.', 'Check the camera cover and permissions, then try again in good light.'],
    run: ctx => mediaTest(ctx, false)
  },
  {
    id: 'microphone', icon: 'mic', title: ['Microphone', 'Microphone'],
    description: ['Observez le niveau sonore pendant que vous parlez.', 'Watch the input level as you speak.'],
    pass: ['Le niveau du microphone réagit à la voix. Qualité audio non évaluée.', 'Microphone level responds to speech. Audio quality untested.'],
    issue: ['Problème d’entrée audio signalé.', 'Audio input problem reported.'],
    advice: ['Vérifiez la sourdine, la source et le gain dans les paramètres audio.', 'Check mute, input device and gain in audio settings.'],
    run: ctx => mediaTest(ctx, true)
  },
  {
    id: 'speakers', icon: 'volume-2', title: ['Haut-parleurs', 'Speakers'],
    description: ['Écoutez séparément les canaux gauche et droit.', 'Listen to the left and right channels separately.'],
    pass: ['Les deux canaux ont été entendus comme prévu.', 'Both channels heard as expected.'],
    issue: ['Problème de restitution audio signalé.', 'Audio output problem reported.'],
    advice: ['Vérifiez la sortie sélectionnée, la balance et le mode mono avant de conclure.', 'Check the selected output, balance and mono settings before drawing conclusions.'],
    run: speakerTest
  },
  {
    id: 'usb', icon: 'usb', title: ['Ports USB', 'USB ports'],
    description: ['Essayez chaque port avec une souris de confiance.', 'Try each port using a trusted mouse.'],
    pass: ['La souris a fonctionné sur les ports essayés. Débit et charge non mesurés.', 'Mouse worked on the ports tried. Speed and charging untested.'],
    issue: ['Problème signalé sur un port USB.', 'USB port problem reported.'],
    advice: ['Repérez le port concerné et comparez avec une seconde souris fonctionnelle.', 'Locate the affected port and compare with a second working mouse.'],
    run: ctx => checklist(ctx, [
      ['Inspectez les ports. N’insérez rien dans un port endommagé.', 'Inspect the ports. Never insert anything into a damaged port.'],
      ['Branchez une souris filaire connue sur chaque port compatible, sans forcer.', 'Gently plug a known working wired mouse into each compatible port.'],
      ['Vérifiez que le pointeur se déplace et que les clics répondent à chaque essai.', 'Check pointer movement and clicks on every port tried.']
    ])
  },
  {
    id: 'chassis', icon: 'laptop', title: ['État extérieur', 'Physical condition'],
    description: ['Examinez le boîtier, les charnières et les grilles.', 'Inspect the case, hinges and vents.'],
    pass: ['Aucun défaut extérieur remarqué sur les éléments examinés.', 'No exterior damage noticed on inspected parts.'],
    issue: ['Anomalie physique signalée.', 'Physical problem reported.'],
    advice: ['Faites examiner l’appareil avant l’achat ou la poursuite des essais.', 'Get the device inspected before purchase or further testing.'],
    run: ctx => checklist(ctx, [
      ['Sans ouvrir le boîtier, cherchez des fissures, déformations ou traces de liquide.', 'Without opening the case, look for cracks, bulges or liquid marks.'],
      ['Inspectez les charnières et les connecteurs présents, sans forcer.', 'Inspect any hinges and connectors without applying force.'],
      ['Vérifiez visuellement que les grilles d’aération sont dégagées.', 'Visually check that the air vents are clear.']
    ])
  }
]

export const guided = checks.map(({ id, icon, title, description }) => ({ id, icon, title, description }))

function element(tag, className = '', text = '') {
  const node = document.createElement(tag)
  if (className) node.className = 'guided-' + className
  node.textContent = text
  return node
}

function button(label, action, kind = 'button') {
  const control = element('button', kind, label)
  control.type = 'button'
  control.addEventListener('click', action)
  return control
}

export function startGuided(id, lang, onResult) {
  const test = checks.find(item => item.id === id)
  if (!test) throw new RangeError('Unknown guided check')
  const t = (fr, en) => lang === 'fr' ? fr : en
  const controller = new AbortController()
  const { signal } = controller
  const dialog = element('dialog', 'dialog')
  dialog.setAttribute('aria-labelledby', 'guided-title')
  const title = element('h2', 'title', t(...test.title))
  title.id = 'guided-title'
  const close = button('×', () => {
    dialog.close()
    cleanup()
  }, 'close')
  close.setAttribute('aria-label', t('Annuler', 'Cancel'))
  const head = element('header', 'header')
  head.append(title, close)
  const panel = element('div', 'panel')
  const status = element('p', 'status')
  status.setAttribute('role', 'status')
  const actions = element('footer', 'actions')
  let observed = test.pass
  const save = verdict => {
    if (!dialog.open) return
    dialog.close()
    cleanup()
    const unknown = verdict === 'unknown'
    onResult({
      status: verdict,
      detail: unknown ? ['Essai non concluant ou non réalisé.', 'Inconclusive or skipped.'] : verdict === 'issue' ? test.issue : observed,
      recommendation: unknown ? test.description : verdict === 'issue' ? test.advice : ['', '']
    })
  }
  const pass = button(t('Fonctionne', 'Works'), () => save('pass'), 'pass')
  pass.disabled = true
  actions.append(
    button(t('Non vérifié', 'Unverified'), () => save('unknown'), 'skip'),
    button(t('Défaut constaté', 'Found a problem'), () => save('issue'), 'issue'),
    pass
  )
  dialog.append(head, panel, status, actions)
  document.body.append(dialog)
  function cleanup() {
    if (signal.aborted) return
    controller.abort()
    dialog.remove()
  }
  dialog.addEventListener('close', cleanup, { once: true })
  window.addEventListener('pagehide', cleanup, { signal })
  dialog.showModal()
  test.run({
    t, panel, signal,
    report: message => { status.textContent = message },
    enable: (ready = true, detail = test.pass) => {
      pass.disabled = !ready
      observed = detail
    }
  })
}

function checklist({ panel, enable, t }, steps) {
  const list = element('ol', 'list')
  for (const step of steps) list.append(element('li', '', t(...step)))
  const confirm = element('label', 'confirm')
  const input = element('input')
  input.type = 'checkbox'
  input.addEventListener('change', () => enable(input.checked))
  confirm.append(input, t('J’ai fait ces vérifications.', 'I have made these checks.'))
  panel.append(list, confirm)
}

function screenTest({ panel, t, enable, report, signal }) {
  const colors = ['white', 'black', 'red', 'green', 'blue']
  const swatches = element('div', 'swatches')
  for (const color of colors) swatches.append(element('span', color))
  panel.append(element('p', '', t(
    'Inspectez chaque couleur à votre rythme. Cliquez ou appuyez sur Espace pour passer à la suivante. Échap interrompt le test.',
    'Inspect each color at your own pace. Click or press Space to advance. Escape stops the test.'
  )), swatches, button(t('Afficher les couleurs', 'Show colors'), () => {
    let index = 0
    const sheet = element('dialog', 'sheet')
    const surface = button('', () => {
      if (++index === colors.length) {
        sheet.close()
        enable()
        report(t('Avez-vous vu des points fixes, des taches ou des lignes ?', 'Did you see fixed dots, patches or lines?'))
      } else show()
    }, 'surface')
    function show() {
      surface.className = 'guided-surface guided-' + colors[index]
      surface.setAttribute('aria-label', t('Couleur suivante', 'Next color') + ' · ' + (index + 1) + '/5')
    }
    show()
    sheet.append(surface)
    document.body.append(sheet)
    function exit() {
      if (document.fullscreenElement === surface) document.exitFullscreen().catch(() => {})
      sheet.remove()
      signal.removeEventListener('abort', exit)
    }
    sheet.addEventListener('close', exit, { once: true })
    signal.addEventListener('abort', exit)
    surface.addEventListener('fullscreenchange', () => {
      if (sheet.open && !document.fullscreenElement) sheet.close()
    })
    sheet.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        sheet.close()
      }
      if (event.repeat) event.preventDefault()
    })
    sheet.showModal()
    // The viewport-sized dialog also works when fullscreen is unavailable.
    surface.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
  }))
}

// Physical positions are independent of the active language. No character,
// sequence, clipboard contents or key timing leaves this short-lived view.
const rows = [
  'Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace',
  'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash',
  'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter',
  'ShiftLeft IntlBackslash KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp',
  'ControlLeft MetaLeft AltLeft Space AltRight MetaRight ControlRight ArrowLeft ArrowDown ArrowRight'
]

function keyboardTest({ panel, t, enable, report, signal }) {
  const pad = element('div', 'keyboard')
  pad.tabIndex = 0
  pad.setAttribute('aria-label', t('Zone de test du clavier', 'Keyboard test area'))
  const keys = new Map()
  for (const row of rows) {
    const line = element('div', 'row')
    for (const code of row.split(' ')) {
      const key = element('span', 'key')
      key.dataset.code = code
      keys.set(code, key)
      line.append(key)
    }
    pad.append(line)
  }
  const seen = new Set()
  function release() {
    for (const key of keys.values()) key.classList.remove('guided-pressed')
  }
  pad.addEventListener('blur', release)
  window.addEventListener('blur', release, { signal })
  pad.addEventListener('keyup', event => keys.get(event.code)?.classList.remove('guided-pressed'))
  pad.addEventListener('keydown', event => {
    if (event.key === 'Escape' || event.key === 'Tab') return
    event.preventDefault()
    if (event.repeat || !event.code || event.code === 'Unidentified') return
    const key = keys.get(event.code)
    key?.classList.add('guided-seen', 'guided-pressed')
    seen.add(event.code)
    report(t('Touches distinctes détectées', 'Distinct keys detected') + ' · ' + seen.size)
    enable(true, [
      'Touches distinctes détectées et validées par l’utilisateur · ' + seen.size,
      'Distinct keys detected and confirmed by the operator · ' + seen.size
    ])
  })
  panel.append(element('p', '', t(
    'Cliquez sur le schéma puis essayez les touches une à une. Les positions sont indicatives. Tab quitte la zone. Échap ferme le test. Certaines touches système ne sont pas transmises.',
    'Select the diagram and press one key at a time. Positions are approximate. Tab leaves the area. Escape closes the test. Some system keys are unavailable.'
  )), pad)
  pad.focus()
}

function pointerTest({ panel, t, enable, report }) {
  const target = element('div', 'pointer')
  const tasks = [
    ['pointermove', t('Déplacer', 'Move')], ['click', t('Clic gauche', 'Left click')],
    ['contextmenu', t('Clic droit', 'Right click')], ['wheel', t('Défiler', 'Scroll')]
  ]
  let done = 0
  for (const [type, label] of tasks) {
    const badge = element('span', 'badge', label)
    target.append(badge)
    target.addEventListener(type, event => {
      event.preventDefault()
      if (badge.classList.contains('guided-done')) return
      badge.classList.add('guided-done')
      badge.textContent = '✓ ' + label
      done++
      report(done + ' / ' + tasks.length)
      if (done === tasks.length) enable()
    }, { passive: false })
  }
  panel.append(element('p', '', t(
    'Effectuez les quatre gestes dans le cadre. Sur un pavé tactile, essayez deux doigts pour le clic droit et le défilement.',
    'Try all four actions in the box. On a trackpad, try two fingers for secondary click and scrolling.'
  )), target)
}

function mediaTest({ panel, t, enable, report, signal }, mic) {
  let stream, audio, frame, limit
  const label = mic ? t('Activer le micro', 'Enable microphone') : t('Activer la webcam', 'Enable camera')
  const display = element(mic ? 'meter' : 'video', mic ? 'meter' : 'preview')
  if (mic) display.setAttribute('aria-label', t('Niveau sonore', 'Input level'))
  else {
    display.muted = true
    display.playsInline = true
  }
  display.hidden = true
  const toggle = button(label, start)
  panel.append(element('p', '', mic ? t(
    'Parlez puis faites une pause. La jauge doit suivre votre voix. Le son reste local, sans enregistrement ni lecture.',
    'Speak, then pause. The meter should follow your voice. Sound stays local with no recording or playback.'
  ) : t(
    'Vérifiez que l’image est nette et suit vos mouvements. L’aperçu reste local, sans enregistrement.',
    'Check that the picture is clear and follows your movements. The preview stays local with no recording.'
  )), display, toggle)

  function stop() {
    clearTimeout(limit)
    cancelAnimationFrame(frame)
    stream?.getTracks().forEach(track => track.stop())
    stream = undefined
    audio?.close().catch(() => {})
    audio = undefined
    if (!mic) display.srcObject = null
    display.hidden = true
    toggle.textContent = label
    toggle.disabled = false
  }
  signal.addEventListener('abort', stop)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && stream) stop()
  }, { signal })
  function meter() {
    const analyzer = audio.createAnalyser()
    audio.createMediaStreamSource(stream).connect(analyzer)
    const buffer = new Float32Array(analyzer.fftSize)
    function tick() {
      analyzer.getFloatTimeDomainData(buffer)
      let sum = 0
      for (const sample of buffer) sum += sample * sample
      const rms = Math.sqrt(sum / buffer.length)
      display.value = Math.min(1, Math.sqrt(rms) * 2)
      // Participation threshold only. A signal is not proof of intelligible speech.
      if (rms > 0.002) enable()
      frame = requestAnimationFrame(tick)
    }
    tick()
  }
  const unavailable = t(
    'Accès interrompu ou indisponible. Vérifiez les autorisations et la source. En cas de doute, choisissez « Non vérifié ».',
    'Access stopped or unavailable. Check permissions and the selected device. If unsure, choose “Unverified”.'
  )
  async function start() {
    if (stream) {
      stop()
      return
    }
    enable(false)
    report(t('En attente de la source…', 'Waiting for input…'))
    toggle.disabled = true
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: mic, video: !mic })
      // Permission can resolve after the operator cancels or closes the app.
      if (signal.aborted || document.hidden) {
        input.getTracks().forEach(track => track.stop())
        stop()
        report(unavailable)
        return
      }
      stream = input
      limit = setTimeout(() => {
        stop()
        report(t('Arrêt automatique après une minute.', 'Stopped automatically after one minute.'))
      }, 60_000)
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => {
          if (stream !== input) return
          stop()
          enable(false)
          report(unavailable)
        }, { once: true })
      }
      display.hidden = false
      if (mic) {
        audio = new AudioContext()
        await audio.resume()
        if (stream !== input) return
        meter()
      } else {
        display.srcObject = stream
        await display.play()
        if (stream !== input) return
        enable()
      }
      toggle.textContent = t('Arrêter', 'Stop')
      toggle.disabled = false
      report(t('Arrêt automatique après une minute.', 'Capture stops after one minute.'))
    } catch {
      stop()
      report(unavailable)
    }
  }
}

function speakerTest({ panel, t, enable, report, signal }) {
  const played = new Set()
  const group = element('div', 'channels')
  const sides = [t('Gauche', 'Left'), t('Droite', 'Right')]
  let audio
  signal.addEventListener('abort', () => audio?.close().catch(() => {}))
  async function play(side) {
    const controls = [...group.children]
    for (const control of controls) control.disabled = true
    report('')
    try {
      audio ??= new AudioContext()
      await audio.resume()
      if (signal.aborted) return
      const oscillator = audio.createOscillator()
      const volume = audio.createGain()
      const stereo = audio.createStereoPanner()
      stereo.pan.value = side === 0 ? -1 : 1
      oscillator.connect(volume).connect(stereo).connect(audio.destination)
      const now = audio.currentTime
      oscillator.frequency.value = 440
      volume.gain.setValueAtTime(0, now)
      volume.gain.linearRampToValueAtTime(0.035, now + 0.08)
      volume.gain.linearRampToValueAtTime(0, now + 0.75)
      oscillator.onended = () => {
        if (signal.aborted) return
        played.add(side)
        controls[side].textContent = '✓ ' + sides[side]
        for (const control of controls) control.disabled = false
        if (played.size === 2) {
          enable()
          report(t('Avez-vous entendu chaque son du bon côté ?', 'Did each tone play on the correct side?'))
        }
      }
      oscillator.start(now)
      oscillator.stop(now + 0.76)
    } catch {
      for (const control of controls) control.disabled = false
      report(t('Lecture impossible. Vérifiez la sortie audio.', 'Playback unavailable. Check your audio output.'))
    }
  }
  sides.forEach((side, index) => group.append(button(side, () => play(index))))
  panel.append(element('p', '', t(
    'Débranchez le casque et baissez le volume. Sélectionnez chaque canal pour jouer un son bref.',
    'Disconnect headphones and lower the volume. Select each channel to play a brief tone.'
  )), group)
}
