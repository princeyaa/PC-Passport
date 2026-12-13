export function compare(checks, claims) {
  const comparisons = []
  for (const id of ['memory', 'storage']) {
    const listed = claims[id]
    if (!Number.isFinite(listed) || listed <= 0) continue
    const ram = id === 'memory'
    const reading = checks.find(c => c.id === id)?.capacityGB
    const measurable = Number.isFinite(reading) && reading > 0
    const tolerance = ram ? 0.10 : 0.02
    const lower = measurable && reading < listed * (1 - tolerance)
    const unit = ram ? ' GiB' : ' GB'
    comparisons.push({
      id: 'listing-' + id, icon: 'scale',
      title: ram ? ['Annonce · RAM', 'Listing · RAM'] : ['Annonce · plus grand disque interne', 'Listing · largest internal drive'],
      status: !measurable ? 'unknown' : lower ? 'issue' : 'pass',
      facts: [
        { label: ['Annonce', 'Listed'], value: listed + unit },
        { label: ['Mesure', 'Measured'], value: measurable ? Number(reading.toFixed(2)) + unit : '—' }
      ],
      detail: !measurable ? ['Comparaison impossible.', 'Cannot compare.']
        : lower ? ['Capacité inférieure à celle annoncée, au-delà de la tolérance.', 'Capacity below listing, outside tolerance.']
          : ['Capacité annoncée atteinte dans la tolérance.', 'Meets listed capacity within tolerance.'],
      recommendation: ram
        ? ['Marge de 10 % pour la mémoire réservée. En cas d’écart, vérifiez les barrettes dans le BIOS.', '10% allowance for reserved memory. Check modules in the BIOS if different.']
        : ['Marge de 2 %. Comparez un seul disque, sans additionner les capacités.', '2% allowance. Compare one drive, without adding capacities.']
    })
  }
  return comparisons
}

export function summarize(checks) {
  const counts = { issue: 0, pass: 0, unknown: 0 }
  for (const check of checks) {
    if (check.status === 'issue' || check.status === 'pass') counts[check.status]++
    else counts.unknown++
  }
  return counts
}

export function escapeText(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c])
}
