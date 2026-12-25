import { calculateGradeLogic, gradingScale, gradeBandIndex } from './grades.js'
import { createOcean } from './ocean.js'
import { LAND } from './land.js'

const $ = (s) => document.querySelector(s)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = gsap.utils.clamp
const { scale } = gradingScale(null)
const COUNT = 3400

function project(current, score, weight) {
  return calculateGradeLogic(
    [current, score].map((score, i) => ({
      score,
      assignment: { points_possible: 100, assignment_group_id: i },
    })),
    [100 - weight, weight].map((group_weight, id) => ({ id, group_weight })),
  )
}

const chapters = [
  {
    name: 'Users',
    stat: '3,400',
    heading: 'people using CanvasCalc',
    text: 'See where your grades stand, then test what your next score would do.',
    action: 'See the reach',
  },
  {
    name: 'Countries',
    stat: '38',
    globe: true,
    heading: '38 countries',
    text: 'Students around the world use CanvasCalc to track work, plan exams and test grades. Drag to spin.',
    action: 'Try a score',
  },
  {
    name: 'What-if',
    stat: '92%',
    heading: 'What if you score 96?',
    text: 'You have an 88% and the final is worth half your grade. Drag the score and watch the tide.',
    action: 'Explore the app',
  },
]

const hero = $('.hero'), sticky = $('.sticky'), type = $('.type'), tour = $('.tour')
const paper = $('.paper'), outro = $('.outro'), exam = $('#exam')
const canvas = $('.ocean')
const calm = () => reduced.matches || $('.motion').ariaPressed === 'true'

let ocean = null
try {
  ocean = createOcean(canvas)
} catch (error) {
  console.warn('Ocean unavailable:', error)
}
document.documentElement.classList.add(ocean ? 'ocean-on' : 'no-ocean')
// Without WebGL2 the page falls back to a plain gradient and the figure as text.
function drain() {
  ocean = null
  document.documentElement.classList.replace('ocean-on', 'no-ocean')
}
canvas.addEventListener('webglcontextlost', drain)

/* ---- 3,400 dots ---------------------------------------------------------- */

const x = new Float32Array(COUNT), y = new Float32Array(COUNT)
const vx = new Float32Array(COUNT), vy = new Float32Array(COUNT)
const alpha = new Float32Array(COUNT).fill(1)
const stiffness = Float32Array.from({ length: COUNT }, () => 26 + Math.random() * 44)
const data = new Float32Array(COUNT * 4)
let targets = null // [[x, y], …] relative to .type
let globe = null // unit vectors on land
let spin = -1.2, spinSpeed = 0.16
let radius = 3, radiusNow = 3
let page = -1, placed = false
let box = { left: 0, top: 0, width: 1, height: 1 }
const stir = new Float32Array(COUNT) // how recently the pointer moved each dot
const grip = Float32Array.from({ length: COUNT }, () => 0.35 + Math.random() * 0.65)
const pointer = { x: -999, y: -999 }
const wake = { x: -999, y: -999, vx: 0, vy: 0 } // where the dots last felt the pointer

// Neighbours in the list stay neighbours on screen, so shapes flow into each other.
function snake(points, column) {
  const key = (p) => Math.floor(p[0] / column)
  return points.sort((a, b) => key(a) - key(b) || (key(a) % 2 ? b[1] - a[1] : a[1] - b[1]))
}

const mask = document.createElement('canvas')
mask.width = 1240
mask.height = 360
const ink = mask.getContext('2d', { willReadFrequently: true })

// Pack exactly COUNT dots into the glyphs on the widest hexagonal grid that fits.
function letters(text) {
  ink.clearRect(0, 0, 1240, 360)
  ink.font = '700 340px Geist'
  ink.letterSpacing = '-12px'
  const m = ink.measureText(text)
  const w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
  const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
  ink.fillText(text, 10 + m.actualBoundingBoxLeft, 10 + m.actualBoundingBoxAscent)
  const pixels = ink.getImageData(0, 0, 1240, 360).data
  const inside = (px, py) => pixels[((py | 0) * 1240 + (px | 0)) * 4 + 3] > 128
  function pack(gap) {
    const points = []
    for (let row = 0, py = 10; py < h + 10; row++, py += gap * 0.866)
      for (let px = 10 + (row % 2) * gap * 0.5; px < w + 10; px += gap)
        if (inside(px, py)) points.push([px, py])
    return points
  }
  let low = 1.5, high = 12
  for (let i = 0; i < 13; i++) {
    const gap = (low + high) / 2
    if (pack(gap).length >= COUNT) low = gap
    else high = gap
  }
  const points = pack(low)
  const k = Math.min((box.width * 0.98) / w, (box.height * 0.88) / h)
  // On tall screens, sit closer to the heading than to the top.
  const middle = box.height / 2 + Math.max(0, (box.height - h * k) / 2 - 30) * 0.45
  // Trim any extras from the outline, where a missing dot does not read as a hole.
  const edge = [], core = []
  for (const p of points) {
    const solid = [-1, 1].every((a) => inside(p[0] + a * low, p[1]) && inside(p[0], p[1] + a * low))
    ;(solid ? core : edge).push(p)
  }
  const keep = COUNT - core.length
  const even = core.concat(Array.from({ length: keep }, (_, i) => edge[Math.floor((i * edge.length) / keep)]))
  radius = Math.max(0.8, low * k * 0.43)
  return snake(
    even.map(([px, py]) => [(px - 10 - w / 2) * k + box.width / 2, (py - 10 - h / 2) * k + middle]),
    28,
  )
}

// Spread points evenly over a sphere, then keep the ones that land on land.
const land = (async () => {
  const image = new Image()
  image.src = LAND
  await image.decode()
  const map = new OffscreenCanvas(256, 128).getContext('2d')
  map.drawImage(image, 0, 0)
  const pixels = map.getImageData(0, 0, 256, 128).data
  function pick(total) {
    const points = []
    for (let i = 0; i < total; i++) {
      const py = 1 - (2 * (i + 0.5)) / total
      const lon = (i * 2.399963229728653) % (Math.PI * 2)
      const row = Math.min(127, Math.floor((Math.acos(py) / Math.PI) * 128))
      const column = Math.floor((lon / (Math.PI * 2)) * 256) % 256
      if (pixels[(row * 256 + column) * 4] > 127) {
        const r = Math.sqrt(1 - py * py)
        points.push([r * Math.cos(lon), py, -r * Math.sin(lon)])
      }
    }
    return points
  }
  let total = 4000
  while (pick(total).length < COUNT) total += 250
  const points = pick(total)
  return Array.from({ length: COUNT }, (_, i) => points[Math.floor((i * points.length) / COUNT)])
})()

function form() {
  const chapter = chapters[page]
  $('#stat').textContent = chapter.stat
  if (!ocean) return
  if (chapter.globe) {
    targets = null
    radius = Math.max(1, box.height * 0.0078)
    land.then((points) => (globe = points)).catch(() => (targets = letters('38')))
  } else {
    globe = null
    targets = letters(chapter.stat)
  }
  invalidate()
}

function moveDots(dt, still) {
  const originY = box.top - scrollY + hero.offsetTop + stickyOffset()
  const c = Math.cos(spin), s = Math.sin(spin)
  const size = Math.min(box.height * 0.465, box.width * 0.46)
  const tilt = 0.38, ct = Math.cos(tilt), st = Math.sin(tilt)
  const reach = Math.max(34, box.width * 0.05)
  // The pointer is a current: it carries dots along its path and does nothing at rest.
  const fromX = wake.x - box.left, fromY = wake.y - originY
  const goX = pointer.x - wake.x, goY = pointer.y - wake.y
  const travel = Math.hypot(goX, goY)
  const stirring = !still && !drag && dt > 0 && wake.x > -900 && pointer.x > -900 && travel > 0.5 && travel < 500
  wake.x = pointer.x
  wake.y = pointer.y
  const limit = stirring ? Math.min(1, 1100 / (travel / dt)) / dt : 0
  const blend = 1 - Math.exp(-dt * 6)
  wake.vx += (goX * limit * 0.55 - wake.vx) * blend * 2.5
  wake.vy += (goY * limit * 0.55 - wake.vy) * blend * 2.5
  const strength = 1 - Math.exp(-dt * 20)
  const cool = Math.exp(-dt * 2.2)
  radiusNow += (radius - radiusNow) * (still ? 1 : 1 - Math.exp(-dt * 5))
  const steps = Math.max(1, Math.ceil(dt / 0.017))
  const h = dt / steps
  for (let i = 0; i < COUNT; i++) {
    let tx = x[i], ty = y[i], opacity = 1
    if (globe) {
      const [gx, gy, gz] = globe[i]
      const rx = gx * c + gz * s, rz = gz * c - gx * s
      tx = box.width / 2 + rx * size
      ty = box.height / 2 - (gy * ct - rz * st) * size
      opacity = clamp(0.1, 1, 0.35 + (rz * ct + gy * st) * 2.4)
    } else if (targets) [tx, ty] = targets[i]
    if (still) {
      x[i] = tx
      y[i] = ty
      vx[i] = vy[i] = 0
      alpha[i] = opacity
    } else {
      const k = stiffness[i], damping = 1.72 * Math.sqrt(k)
      for (let n = 0; n < steps; n++) {
        vx[i] += ((tx - x[i]) * k - vx[i] * damping) * h
        vy[i] += ((ty - y[i]) * k - vy[i] * damping) * h
        x[i] += vx[i] * h
        y[i] += vy[i] * h
      }
      alpha[i] += (opacity - alpha[i]) * (1 - Math.exp(-dt * 7))
    }
    if (stirring) {
      const dx = x[i] - fromX, dy = y[i] - fromY
      const t = clamp(0, 1, (dx * goX + dy * goY) / (travel * travel))
      const ox = dx - goX * t, oy = dy - goY * t
      const near = Math.exp(-(ox * ox + oy * oy) / (reach * reach))
      if (near > 0.02) {
        const pull = near * strength * grip[i]
        vx[i] += (wake.vx - vx[i]) * pull
        vy[i] += (wake.vy - vy[i]) * pull
        stir[i] = Math.min(1, stir[i] + (near * grip[i] * travel) / 90)
      }
    }
    stir[i] *= cool
    data[i * 4] = x[i] + box.left
    data[i * 4 + 1] = y[i] + originY
    data[i * 4 + 2] = alpha[i]
    data[i * 4 + 3] = still ? 0 : stir[i] * 0.7
  }
}

/* ---- Chapters, tide and depth ------------------------------------------- */

const stickyOffset = () => clamp(0, hero.offsetHeight - sticky.offsetHeight, scrollY - hero.offsetTop)
const OFF = -1e4
const water = { far: OFF, shore: innerHeight * 1.1, deep: 0 }
let quiet = [0, 0, 1, 1]
let floor = 0 // lowest the text reaches, so the beach never runs under it

function goal() {
  const vh = innerHeight
  const past = scrollY - (hero.offsetHeight - vh)
  if (past > 0) {
    const sheet = paper.getBoundingClientRect()
    // Past the middle of the beach, switch to the coast on its far side.
    if (sheet.top < -vh * 0.5 && sheet.bottom < sheet.height * 0.5 + vh) {
      const foot = $('footer').getBoundingClientRect()
      return { shore: foot.top - 90, far: sheet.bottom, deep: 0.25, fixed: true }
    }
    return { shore: Math.min(vh * 1.5, sheet.top), far: OFF, deep: clamp(0, 1, past / (vh * 0.9)), fixed: sheet.top < vh * 1.5 }
  }
  if (page === 1) return { shore: vh * 1.45, deep: 0.35 }
  if (page === 2) return { shore: gsap.utils.interpolate(floor + 40, vh * 1.18, exam.value / 100), deep: 0 }
  return { shore: Math.max(floor + 80, vh * 0.92), deep: 0 }
}

// The quiet patch travels with the hero copy, then moves to the closing headline.
function calmPatch() {
  if (scrollY < hero.offsetHeight) {
    const [cx, cy, rx, ry] = quiet
    return [cx, cy + sticky.getBoundingClientRect().top, rx, ry]
  }
  const r = $('.outro h2').getBoundingClientRect()
  return [r.left + r.width / 2, r.bottom, r.width * 0.55, r.height]
}

function measure() {
  const type_ = type.getBoundingClientRect(), stick = sticky.getBoundingClientRect()
  box = { left: type_.left, top: type_.top - stick.top, width: type_.width, height: type_.height }
  const copy = $(page === 2 ? '.experiment' : '.narrative p').getBoundingClientRect()
  const head = $('.narrative h2').getBoundingClientRect()
  floor = copy.bottom - stick.top
  const middle = (head.top + copy.bottom) / 2 - stick.top
  quiet = [innerWidth / 2, middle, Math.max(head.width, copy.width) * 0.62, (copy.bottom - head.top) * 0.8]
}

function setPage(next) {
  page = next
  const { heading, text, action } = chapters[page]
  $('.narrative h2').textContent = heading
  $('.narrative p').textContent = text
  $('.experiment').hidden = page !== 2
  $('.forward').textContent = action
  Array.from($('.steps').children).forEach((b, i) =>
    i === page ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'),
  )
  measure()
  if (placed) form()
  // The change of chapter lands in the water, too.
  if (ocean && placed && !calm()) ocean.splash(box.left, box.top + box.height, 60, 0.16, box.width, 0)
}

function sync() {
  const next = clamp(0, 2, Math.round((scrollY * 2) / (hero.offsetHeight - sticky.offsetHeight)))
  if (page !== next) setPage(next)
  const bar = $('header').offsetHeight / 2
  const sheet = paper.getBoundingClientRect()
  // The tour's tabs leave before the surf reaches them.
  $('.tour-progress').style.opacity = clamp(0, 1, (sheet.top / innerHeight - 0.84) / 0.13)
  $('header').classList.toggle('on-paper', sheet.top < bar && sheet.bottom > bar)
  invalidate()
}

function go(i) {
  scrollTo({
    top: (i * (hero.offsetHeight - sticky.offsetHeight)) / 2,
    behavior: calm() ? 'instant' : 'smooth',
  })
}
chapters.forEach(({ name }, i) => {
  const b = document.createElement('button')
  b.ariaLabel = name
  b.onclick = () => go(i)
  $('.steps').append(b)
})
$('.forward').onclick = () => {
  if (page === 2) $('#product').scrollIntoView({ behavior: calm() ? 'instant' : 'smooth' })
  else go(page + 1)
}
exam.oninput = () => {
  const score = Number(exam.value)
  const grade = project(88, score, 50)
  $('#points').textContent = score + ' / 100'
  chapters[2].stat = Number(grade.toFixed(1)) + '%'
  chapters[2].heading = 'What if you score ' + score + '?'
  $('.narrative h2').textContent = chapters[2].heading
  form()
  if (ocean && !calm()) ocean.splash(0, water.shore - 20, 40, 0.06, innerWidth, 0)
}

/* ---- Pointer ------------------------------------------------------------- */

addEventListener(
  'pointermove',
  (e) => {
    const jump = pointer.x < -900 ? 0 : Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y)
    if (ocean && !calm() && jump && jump < 400)
      ocean.splash(
        pointer.x,
        pointer.y,
        20,
        Math.min(0.13, 0.03 + jump * 0.002),
        e.clientX - pointer.x,
        e.clientY - pointer.y,
      )
    if (drag) {
      spin += (e.clientX - pointer.x) * 0.006
      spinSpeed = clamp(-3, 3, (e.clientX - pointer.x) * 0.25)
    }
    pointer.x = e.clientX
    pointer.y = e.clientY
    invalidate()
  },
  { passive: true },
)
function leave() {
  pointer.x = pointer.y = -999
  drag = false
}
let drag = false
type.addEventListener('pointerdown', () => (drag = page === 1))
addEventListener('pointerdown', (e) => {
  if (ocean && !calm()) ocean.splash(e.clientX, e.clientY, 30, 0.9)
})
addEventListener('pointerup', (e) => {
  drag = false
  if (e.pointerType !== 'mouse') leave()
})
addEventListener('pointercancel', leave)
document.documentElement.addEventListener('pointerleave', leave)

/* ---- Frame loop ---------------------------------------------------------- */

let frame = 0, last = 0, time = 40, slow = 0
function invalidate() {
  if (!frame) frame = requestAnimationFrame(tick)
}
function tick(now) {
  frame = 0
  if (!ocean || !placed) return
  const elapsed = (now - last) / 1000
  const dt = clamp(0, 0.05, elapsed)
  last = now
  const still = calm()
  const next = goal()
  const ease = still ? 1 : 1 - Math.exp(-dt * 2.6)
  // Coasts that belong to the page move with it exactly; the tide eases.
  water.shore += (next.shore - water.shore) * (next.fixed ? 1 : ease)
  water.far = next.far ?? OFF
  water.deep += (next.deep - water.deep) * ease
  if (!still) {
    time += dt
    spinSpeed += (0.16 - spinSpeed) * (1 - Math.exp(-dt * 1.5))
    if (!drag) spin += spinSpeed * dt
  }
  const onHero = scrollY < hero.offsetHeight
  if (onHero) moveDots(dt, still)
  ocean.render(
    still ? 0 : dt,
    { time, shore: water.shore, far: water.far, page: scrollY, deep: water.deep, scroll: scrollY * 0.35, calm: calmPatch() },
    onHero ? { data, count: COUNT, radius: radiusNow } : null,
  )
  // Drop water resolution on machines that cannot hold the frame rate.
  if (!still && elapsed < 0.2) slow = elapsed > 0.024 ? slow + 1 : Math.max(0, slow - 0.5)
  if (slow > 45 && ocean.detail > 0.5) {
    ocean.detail = Math.max(0.5, ocean.detail - 0.2)
    slow = 0
  }
  if (!still) invalidate()
}
addEventListener('error', (e) => e.filename?.endsWith('ocean.js') && drain())

$('.motion').onclick = (e) => {
  const paused = e.currentTarget.ariaPressed !== 'true'
  e.currentTarget.ariaPressed = String(paused)
  e.currentTarget.firstElementChild.textContent = paused ? 'Resume' : 'Pause'
  document.documentElement.classList.toggle('paused', paused)
  last = performance.now()
  invalidate()
}
reduced.addEventListener('change', invalidate)
addEventListener('scroll', sync, { passive: true })

function layout() {
  if (ocean) ocean.resize()
  measure()
  if (placed) form()
}
sync()
await document.fonts.load('700 340px Geist')
layout()
// The first arrangement washes in from the beach.
for (let i = 0; i < COUNT; i++) {
  x[i] = Math.random() * box.width
  y[i] = box.height * (1.5 + Math.random() * 0.9)
}
placed = true
last = performance.now()
form()
let resizing
new ResizeObserver(() => {
  clearTimeout(resizing)
  resizing = setTimeout(layout, 60)
}).observe(document.documentElement)
new ResizeObserver(() => {
  clearTimeout(resizing)
  resizing = setTimeout(layout, 60)
}).observe(canvas)

/* ---- Product tour -------------------------------------------------------- */

// The gauge shows 80 to 100%, with a mark where each letter grade begins.
const gaugeLevel = (percent) => clamp(0, 1, (percent - 80) / 20)
for (const [letter, from] of scale)
  if (from > 84 && from < 97) {
    const mark = document.createElement('i')
    mark.textContent = letter
    mark.style.setProperty('--at', gaugeLevel(from))
    $('.marks').append(mark)
  }

function updateGrade() {
  const dropped = $('#drop').ariaPressed === 'true'
  const added = $('#extra').ariaPressed === 'true'
  const rows = [[80, 85]]
  if (!dropped) rows.push([8, 15])
  if (added) rows.push([5, 0])
  const grade = calculateGradeLogic(
    rows.map(([score, points_possible]) => ({ score, assignment: { points_possible } })),
    [],
  )
  $('#projected').textContent = grade.toFixed(2) + '%'
  $('#letter').textContent = scale[gradeBandIndex(grade, scale)][0]
  $('.gauge').style.setProperty('--level', gaugeLevel(grade))
  $('#drop').textContent = dropped ? 'Restore' : 'Drop'
  $('#extra').textContent = added ? 'Remove' : 'Add'
}
for (const id of ['#drop', '#extra', '.pin']) {
  const b = $(id)
  b.onclick = () => {
    b.ariaPressed = b.ariaPressed === 'true' ? 'false' : 'true'
    if (id === '.pin') b.textContent = b.ariaPressed === 'true' ? 'Pinned ✓' : 'Pin note'
    else updateGrade()
  }
}
updateGrade()
const days = [
  ['Mon', 'Monday', ['10:00 AM', 'Math review', 'study']],
  ['Tue', 'Tuesday', ['11:59 PM', 'Chemistry lab', 'due'], ['7:00 PM', 'Practice problems', 'study']],
  ['Wed', 'Wednesday', ['10:00 AM', 'Calculus quiz', 'due'], ['4:30 PM', 'Soccer practice', 'personal'], ['8:00 PM', 'Read Hamlet', 'study']],
  ['Thu', 'Thursday', ['4:00 PM', 'Reading notes', 'study'], ['11:59 PM', 'Lab report', 'due']],
  ['Fri', 'Friday', ['9:00 AM', 'History test', 'due'], ['2:00 PM', 'Studio critique', 'due'], ['7:30 PM', 'Movie night', 'personal']],
  ['Sat', 'Saturday', ['1:00 PM', 'Group project', 'study']],
  ['Sun', 'Sunday', ['3:00 PM', 'Exam prep', 'study'], ['6:00 PM', 'Plan next week', 'personal']],
]
const kinds = { due: 'Due', study: 'Study', personal: 'Personal' }
// The tide is the number of things on each day.
const tideAt = (i) => 128 - (days[clamp(0, 6, i)].length - 3) * 15
let curve = `M-50 ${tideAt(0)}`
for (let i = 0; i <= 7; i++) curve += `C${i * 100} ${tideAt(i - 1)} ${i * 100} ${tideAt(i)} ${i * 100 + 50} ${tideAt(i)}`
$('.swell path').setAttribute('d', curve + 'V200H-50Z')
days.forEach(([day, name, ...items], i) => {
  const b = document.createElement('button')
  b.innerHTML = `${day}<strong>${12 + i}</strong>`
  b.onclick = () => {
    for (const other of $('.week').children) other.ariaPressed = String(other === b)
    $('.bay').style.setProperty('--day', (i + 0.5) / 7)
    $('.bay').style.setProperty('--tide', tideAt(i) / 200)
    $('#load').textContent = `${items.length} thing${items.length > 1 ? 's' : ''} on ${name}`
    $('.agenda').innerHTML = items
      .map(([at, what, kind]) => `<div class="row"><time>${at}</time><span>${what}</span><em class="${kind}">${kinds[kind]}</em></div>`)
      .join('')
  }
  $('.week').append(b)
})
$('.week').children[2].click()

function setupTour() {
  const tour = $('.tour')
  const stage = $('.tour-stage')
  const panels = [...tour.querySelectorAll('.panel')]
  const progress = [...tour.querySelectorAll('.tour-progress button')]
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const timeline = gsap.timeline({ paused: true })
  let active = -1
  let pinned = false
  let frame = 0
  // Hold each feature still between the two scroll-controlled transitions.
  timeline.set({}, {}, 2)
  for (let i = 0; i < panels.length - 1; i++) {
    const time = i + 0.24
    const old = panels[i],
      next = panels[i + 1]
    timeline.to(
      old.querySelector('.caption'),
      { y: -36, opacity: 0, duration: 0.27, ease: 'power1.in' },
      time,
    )
    timeline.to(
      old.querySelector('.sheet'),
      { yPercent: -50, scale: 0.85, rotationX: 9, opacity: 0, duration: 0.34, ease: 'power1.in' },
      time,
    )
    timeline.fromTo(
      next.querySelector('.sheet'),
      { yPercent: 54, scale: 0.9, rotationX: -9, opacity: 0 },
      { yPercent: 0, scale: 1, rotationX: 0, opacity: 1, duration: 0.34, ease: 'power1.out' },
      time + 0.18,
    )
    timeline.fromTo(
      next.querySelector('.caption'),
      { y: 30, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.27, ease: 'power1.out' },
      time + 0.25,
    )
  }
  function measure() {
    const bar = $('header').offsetHeight
    const tallest = Math.max(...panels.map((p) => p.offsetHeight))
    const fits = innerHeight - bar >= tallest + (pinned ? 110 : 30)
    pinned = fits && !motion.matches
    tour.classList.toggle('is-pinned', pinned)
    if (!pinned) {
      timeline.time(0)
      panels.forEach((p) => (p.inert = false))
      active = -1
    }
    render()
  }
  function render() {
    frame = 0
    if (!pinned) return
    const span = tour.offsetHeight - stage.offsetHeight
    const position = gsap.utils.clamp(
      0,
      2,
      (2 * ($('header').offsetHeight - tour.getBoundingClientRect().top)) / span,
    )
    timeline.time(position, true)
    const index = Math.round(position)
    if (index !== active) {
      active = index
      panels.forEach((panel, i) => {
        panel.inert = i !== active
        if (i === active) progress[i].setAttribute('aria-current', 'step')
        else progress[i].removeAttribute('aria-current')
      })
    }
    progress.forEach((button, i) =>
      button.style.setProperty('--fill', gsap.utils.clamp(0, 1, (position - i + 0.5) * 1.5)),
    )
  }
  progress.forEach(
    (button, i) =>
      (button.onclick = () => {
        const start = scrollY + tour.getBoundingClientRect().top - $('header').offsetHeight
        scrollTo({ top: start + (i * (tour.offsetHeight - stage.offsetHeight)) / 2, behavior: 'smooth' })
      }),
  )
  addEventListener(
    'scroll',
    () => {
      if (!frame && pinned) frame = requestAnimationFrame(render)
    },
    { passive: true },
  )
  addEventListener('resize', measure)
  motion.addEventListener('change', measure)
  measure()
}
setupTour()
