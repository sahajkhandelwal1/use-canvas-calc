import { calculateGradeLogic, gradingScale, gradeBandIndex } from './grades.js'
const $ = (s) => document.querySelector(s)
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const { scale } = gradingScale(null)
function project(current, score, weight) {
  const grade = calculateGradeLogic(
    [current, score].map((score, i) => ({
      score,
      assignment: { points_possible: 100, assignment_group_id: i },
    })),
    [100 - weight, weight].map((group_weight, id) => ({ id, group_weight })),
  )
  return [grade, scale[gradeBandIndex(grade, scale)][0]]
}
await document.fonts.load('700 150px Geist')
signal()

function signal() {
  const chapters = [
    [
      'Users',
      '3,400',
      'People using CanvasCalc',
      'Try a score and see how it changes your Canvas grade before the assignment comes back.',
      'See the reach',
    ],
    [
      'Countries',
      '36',
      'Countries represented',
      'Students around the world use CanvasCalc to track assignments, plan exams and explore grades.',
      'Try a score',
    ],
    [
      'What-if',
      '92%',
      'What if you score 96?',
      'You have an 88%. Drag the slider to try a final worth half your grade.',
      'Explore the app',
    ],
  ]
  const canvas = $('.type canvas'),
    ctx = canvas.getContext('2d')
  const mask = document.createElement('canvas')
  mask.width = 1220
  mask.height = 350
  const ink = mask.getContext('2d', { willReadFrequently: true })
  const dots = Array.from({ length: 3400 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.095 + Math.random() * 0.09,
    phase: i * 0.31,
  }))
  let page = -1,
    frame,
    w,
    h,
    targets = [],
    tick = 0
  const pointer = { x: -500, y: -500 }
  function form() {
    ink.clearRect(0, 0, 1220, 350)
    ink.fillStyle = '#000'
    ink.textBaseline = 'alphabetic'
    ink.font = '720 360px Geist'
    ink.letterSpacing = '-20px'
    const text = chapters[page][1],
      m = ink.measureText(text)
    const x = 20 + m.actualBoundingBoxLeft,
      y = 15 + m.actualBoundingBoxAscent
    ink.fillText(text, x, y)
    const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight,
      height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
    const k = Math.min((w * 0.98) / width, (h * 0.84) / height)
    const pixels = ink.getImageData(0, 0, 1220, 350).data
    const grid = []
    for (let j = 0; j < 350; j += 3)
      for (let i = 0; i < 1220; i += 3) {
        if (pixels[(j * 1220 + i) * 4 + 3] > 100)
          grid.push([(i - 20 - width / 2) * k + w / 2, (j - 15 - height / 2) * k + h / 2])
      }
    targets = dots.map((_, i) => grid[Math.floor((i * grid.length) / dots.length)])
    $('#stat').textContent = text + ' ' + chapters[page][0]
    tick = 0
    queue()
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function draw() {
    frame = 0
    tick++
    ctx.clearRect(0, 0, w, h)
    const r = Math.max(0.65, Math.min(w / 265, h / 96)) * (page === 1 ? 0.76 : 1)
    dots.forEach((dot, i) => {
      const [a, b] = targets[i]
      const speed = still || tick > 70 ? 1 : dot.speed
      dot.x += (a - dot.x) * speed
      dot.y += (b - dot.y) * speed
      const dx = dot.x - pointer.x,
        dy = dot.y - pointer.y
      const effect = still ? 0 : Math.max(0, 1 - Math.hypot(dx, dy) / 90) ** 2
      ctx.fillStyle =
        effect > 0.12 ? '#6e49fc' : i % 11 === 0 ? '#6594ff' : i % 5 === 0 ? '#1734b7' : '#2758f8'
      ctx.beginPath()
      ctx.arc(
        dot.x + dx * effect * 1.55,
        dot.y + dy * effect * 1.55,
        r * (0.85 + 0.17 * Math.sin(dot.phase)),
        0,
        Math.PI * 2,
      )
      ctx.fill()
    })
    if (!still && tick <= 70) queue()
  }
  canvas.onpointermove = (e) => {
    pointer.x = e.offsetX
    pointer.y = e.offsetY
    queue()
  }
  canvas.onpointerleave = () => {
    pointer.x = -500
    queue()
  }
  function go(i) {
    window.scrollTo({
      top: (i * ($('.signal').offsetHeight - $('.sticky').offsetHeight)) / 2,
      behavior: still ? 'instant' : 'smooth',
    })
  }
  chapters.forEach(([label], i) => {
    const b = document.createElement('button')
    b.ariaLabel = label
    b.onclick = () => go(i)
    $('.steps').append(b)
  })
  function sync() {
    const next = Math.min(
      2,
      Math.max(0, Math.round((scrollY * 2) / ($('.signal').offsetHeight - $('.sticky').offsetHeight))),
    )
    if (page === next) return
    page = next
    $('.sticky').dataset.scene = page
    const [name, , heading, desc, action] = chapters[page]
    $('.index').textContent = '0' + (page + 1)
    $('.name').textContent = name
    $('.narrative h2').textContent = heading
    $('.narrative p').textContent = desc
    $('.experiment').style.display = page === 2 ? 'block' : 'none'
    $('.forward').innerHTML = action + ' <span>↓</span>'
    Array.from($('.steps').children).forEach((b, i) =>
      i === page ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'),
    )
    if (!still)
      gsap.fromTo(
        '.narrative',
        { y: 12, opacity: 0.15 },
        { y: 0, opacity: 1, duration: 0.45, overwrite: true },
      )
    if (w) form()
  }
  $('.forward').onclick = () => {
    if (page === 2) $('#product').scrollIntoView({ behavior: still ? 'instant' : 'smooth' })
    else go(page + 1)
  }
  $('#exam').oninput = (e) => {
    const score = Number(e.target.value)
    $('#points').textContent = score + ' / 100'
    const [value] = project(88, score, 50)
    chapters[2][1] = value + '%'
    chapters[2][2] = 'What if you score ' + score + '?'
    if (page === 2) {
      $('.narrative h2').textContent = chapters[2][2]
      form()
    }
  }
  $('#points').textContent = '96 / 100'
  addEventListener('scroll', sync, { passive: true })
  sync()
  new ResizeObserver(() => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    canvas.width = w * 2
    canvas.height = h * 2
    ctx.scale(2, 2)
    if (!tick)
      dots.forEach((d) => {
        d.x *= w
        d.y *= h
      })
    form()
  }).observe(canvas)
}

function waves(canvas, closing) {
  const ctx = canvas.getContext('2d')
  new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    canvas.width = w * 2
    canvas.height = h * 2
    ctx.scale(2, 2)
    for (let line = 0; line < 62; line++) {
      const t = line / 62
      ctx.fillStyle = closing
        ? 'rgba(154,192,255,' + (0.28 + 0.57 * t) + ')'
        : 'rgba(65,109,235,' + (0.05 + 0.24 * t) + ')'
      ctx.beginPath()
      for (let x = 0; x < w; x += 6) {
        const u = x / w
        const y =
          h *
          (0.48 +
            0.24 * Math.sin(u * 6.5 + 1.3 + t * 2.6) +
            0.23 * (t - 0.5) +
            0.06 * Math.sin(u * 13 - t * 2))
        const r = (closing ? 1.15 : 0.92) * (1 - 0.5 * Math.sin(u * 3.14))
        ctx.moveTo(x + r, y)
        ctx.arc(x, y, r, 0, 2 * Math.PI)
      }
      ctx.fill()
    }
  }).observe(canvas)
}
waves($('.sky canvas'), false)
waves($('.outro canvas'), true)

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
  $('#projected').textContent = grade.toFixed(2) + '% · ' + scale[gradeBandIndex(grade, scale)][0]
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
  ['Mon', 'Math review', 'English essay outline'],
  ['Tue', 'Chemistry lab', 'Practice problems'],
  ['Wed', 'Calculus quiz', 'Soccer practice'],
  ['Thu', 'Reading notes', 'Lab report'],
  ['Fri', 'History test', 'Studio critique'],
  ['Sat', 'Group project', 'Movie night'],
  ['Sun', 'Exam prep', 'Plan next week'],
]
days.forEach(([day, morning, evening], i) => {
  const b = document.createElement('button')
  b.innerHTML = day + '<strong>' + (12 + i) + '</strong>'
  b.onclick = () => {
    for (const other of $('.week').children) other.ariaPressed = String(other === b)
    $('.agenda').innerHTML =
      '<div class="row"><time>10:00 AM</time>' +
      morning +
      '</div><div class="row"><time>4:30 PM</time>' +
      evening +
      '</div>'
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
  const colors = ['#273f9d', '#105b59', '#593890']
  const timeline = gsap.timeline({ paused: true })
  stage.style.setProperty('--halo', colors[0])
  const waves = $('.tour-waves')
  let active = -1
  let pinned = false
  let frame = 0
  waves.setAttribute('role', 'presentation')
  drawWaveBackground()
  function drawWaveBackground() {
    // A fixed drawing surface keeps scrolling independent of canvas redraws.
    waves.width = 1800
    waves.height = 1000
    const ctx = waves.getContext('2d')
    for (let line = 0; line < 65; line++) {
      ctx.fillStyle = 'rgba(169,209,255,' + (0.18 + line * 0.007) + ')'
      ctx.beginPath()
      for (let x = 0; x < 1800; x += 9) {
        const t = line / 65
        const y = 510 + 290 * Math.cos(x / 320 + t * 1.8) + 115 * Math.sin(x / 180 - t * 2) + 120 * t
        ctx.moveTo(x + 1.3, y)
        ctx.arc(x, y, 1.3, 0, Math.PI * 2)
      }
      ctx.fill()
    }
  }
  // Hold each feature still between the two scroll-controlled transitions.
  timeline.set(stage, { '--halo': colors[0] }, 0)
  timeline.fromTo(waves, { yPercent: -10 }, { yPercent: 10, duration: 2, ease: 'none' }, 0)
  for (let i = 0; i < panels.length - 1; i++) {
    const time = i + 0.24
    const old = panels[i],
      next = panels[i + 1]
    timeline.to(stage, { '--halo': colors[i + 1], duration: 0.52, ease: 'sine.inOut' }, time)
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
