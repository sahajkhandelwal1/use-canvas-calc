// A live shoreline in WebGL2, seen from above. No dependencies.
//
//   1. simulate  a wave equation on a floating point texture (ripples, wakes)
//   2. water     swell, reef, caustics, foam and sand, lit using those ripples
//   3. dots      buoys that sample the same texture, so they ride the waves
//
// The heightfield approach follows Evan Wallace's WebGL Water (MIT).
// All positions passed in are CSS pixels from the top left of the canvas.

const MAX_SPLASHES = 12
const STEP = 1 / 60

const fullscreen = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`

const simulate = `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform vec2 uGrid, uRes;
uniform float uShift;
uniform int uCount;
uniform vec4 uSplash[${MAX_SPLASHES}]; // x, y, radius, strength
uniform vec2 uStroke[${MAX_SPLASHES}]; // from x, y to x + stroke
out vec4 state;
void main() {
  vec2 texel = 1. / uGrid;
  // Scrolling moves the camera, so ripples drift with the water beneath them.
  vec2 uv = gl_FragCoord.xy * texel - vec2(0., uShift / uRes.y);
  vec2 now = texture(uState, uv).xy;
  float around = texture(uState, uv + vec2(texel.x, 0.)).x + texture(uState, uv - vec2(texel.x, 0.)).x
               + texture(uState, uv + vec2(0., texel.y)).x + texture(uState, uv - vec2(0., texel.y)).x;
  float next = (now.x * 2. - now.y + (around - 4. * now.x) * .24) * .986;
  vec2 p = vec2(gl_FragCoord.x, uGrid.y - gl_FragCoord.y) * texel * uRes;
  for (int i = 0; i < uCount; i++) {
    vec2 from = p - uSplash[i].xy, stroke = uStroke[i];
    vec2 d = (from - stroke * clamp(dot(from, stroke) / max(dot(stroke, stroke), 1e-4), 0., 1.)) / uSplash[i].z;
    next += uSplash[i].w * exp(-dot(d, d));
  }
  // Absorb waves at the border instead of reflecting them back.
  vec2 edge = min(gl_FragCoord.xy, uGrid - gl_FragCoord.xy);
  next *= mix(.86, 1., smoothstep(0., 14., min(edge.x, edge.y)));
  state = vec4(clamp(next, -4., 4.), now.x, 0., 1.);
}`

const water = `#version 300 es
precision highp float;
uniform sampler2D uState;
uniform vec2 uGrid, uRes, uTarget;
uniform float uTime, uShore, uFar, uDeep, uScroll, uPage, uScale;
uniform vec4 uCalm; // centre and radii of a quiet patch, so copy stays readable
out vec4 color;

float hash(vec2 v) {
  uvec2 q = uvec2(ivec2(v)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15;
  return float(n * 2798796415u) / 4294967295.;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
const mat2 turn = mat2(.8, .6, -.6, .8);
float fbm(vec2 p) {
  float sum = 0., amp = .5;
  for (int i = 0; i < 4; i++) { sum += amp * noise(p); p = turn * p * 2.03 + 7.1; amp *= .5; }
  return sum / .9375;
}
float swell(vec2 p) {
  float a = noise(turn * p * vec2(2.4, 5.2) + vec2(uTime * .16, -uTime * .3));
  float b = noise(p * vec2(7., 10.) + vec2(-uTime * .34, uTime * .4) + a * 1.6);
  float c = noise(turn * p * 21. + vec2(uTime * .7, uTime * .5) + b * 2.);
  return a * .62 + b * .27 + c * .11;
}
// Thin bright threads where two drifting noise fields cross zero.
float threads(vec2 p, float t) {
  vec2 bend = vec2(noise(p * 1.3 + t), noise(p * 1.3 - t + 9.)) * 1.5;
  float a = abs(noise(p * 2. + bend + t * .5) * 2. - 1.);
  float b = abs(noise(turn * p * 2.9 - bend - t * .4) * 2. - 1.);
  return pow(1. - min(a, b), 14.);
}

// Foam is a froth of bubbles: bright walls between irregular cells.
float froth(vec2 p) {
  vec2 i = floor(p), f = p - i;
  float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), c = i + g;
    vec2 o = vec2(hash(c), hash(c + 37.));
    o = .5 + .42 * sin(uTime * .35 + o * 6.2831);
    float r = length(g + o - f);
    if (r < a) { b = a; a = r; } else b = min(b, r);
  }
  return smoothstep(.22, .02, b - a);
}

vec3 beach(vec2 p, float d) {
  float grain = hash(floor(p * uScale * 1.5) + 4096.) * .03;
  vec3 sand = mix(vec3(.80, .775, .73), vec3(.90, .885, .85), smoothstep(-.05, -.34, d));
  sand += grain + (fbm(p * vec2(3., 8.)) - .5) * .05 - .015;
  float wet = smoothstep(-.13, -.01, d + (fbm(p * 4.) - .5) * .09);
  return mix(sand, sand * vec3(.79, .815, .82), wet);
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, uTarget.y - gl_FragCoord.y) / uTarget * uRes;
  vec2 here = px / uScale;
  vec2 world = here + vec2(0., uScroll / uScale);

  vec2 uv = vec2(px.x, uRes.y - px.y) / uRes, texel = 1. / uGrid;
  float height = texture(uState, uv).x;
  vec2 ripple = vec2(texture(uState, uv + vec2(texel.x, 0.)).x - texture(uState, uv - vec2(texel.x, 0.)).x,
                     texture(uState, uv - vec2(0., texel.y)).x - texture(uState, uv + vec2(0., texel.y)).x);

  float e = .006, s = swell(world);
  vec2 slope = vec2(swell(world + vec2(e, 0.)) - s, swell(world + vec2(0., e)) - s) / e * .055;
  slope += ripple * 1.1;

  // Distance from the waterline. Positive is water, negative is beach.
  // Coast shapes are measured from the waterline, so they hold still while the page scrolls.
  vec2 near = vec2(here.x, (px.y - uShore) / uScale);
  float cove = (fbm(near * vec2(1.7, 1.1) + 4.) - .5) * .3 + (noise(near * 9. + uTime * .06) - .5) * .035;
  float swash = .02 * sin(uTime * .5 + here.x * 1.7) + .008 * sin(uTime * .83 - here.x * 4.);
  float d = (uShore - px.y) / uScale + cove + swash + (here.x - uRes.x / uScale * .5) * .05 - ripple.y * .03;

  // A second coast facing the other way: sand above it, sea below.
  vec2 across = vec2(here.x, (px.y - uFar) / uScale);
  float other = across.y + (fbm(across * vec2(1.6, 1.1) + 21.) - .5) * .3 + (noise(across * 9. - uTime * .06) - .5) * .035
              - .02 * sin(uTime * .46 + here.x * 2.1) + ripple.y * .03;
  d = min(d, other);

  // The coast bends around the copy, whatever the tide is doing.
  float fromCopy = length((px - uCalm.xy) / max(uCalm.zw, 1.));
  float open = smoothstep(.55, 1.25, fromCopy);
  d += .2 * smoothstep(1.9, .7, fromCopy);

  // About a pixel. fwidth() is unreliable beside the early return below.
  float w = 1.4 / uScale;

  // Dry sand fills most of the reading sections, so leave before the costly part.
  vec2 land = px / uScale + vec2(0., uPage / uScale);
  if (d < -.3) { color = vec4(beach(land, d), 1.); return; }
  float deep = uDeep * smoothstep(.12, .75, d);

  vec2 refracted = world + slope * .12;
  float reef = fbm(refracted * 2.3 + 11.) * .65 + fbm(refracted * 6.5) * .35;
  vec3 sea = mix(vec3(.36, .85, .80), vec3(.0, .53, .53), smoothstep(.0, .15, d));
  sea = mix(sea, vec3(.0, .335, .375), smoothstep(.08, .5, d));
  sea *= mix(1., mix(.62, 1.2, smoothstep(.36, .64, reef)), smoothstep(.04, .3, d));
  sea = mix(sea, vec3(.004, .115, .145) * mix(.7, 1.45, smoothstep(.3, .7, reef)), deep);

  float light = mix(.25, 1., open) * threads(refracted * 2.1, uTime * .13);
  sea += light * mix(vec3(.12, .3, .26) * mix(.7, .16, smoothstep(0., .4, d)), vec3(.0, .04, .044), deep);

  // Sun from the upper left.
  float facing = dot(slope, vec2(-.62, -.78));
  sea *= 1. + clamp(facing, -.8, 1.1) * .62;
  vec3 normal = normalize(vec3(-slope * 1.5, 1.));
  float glint = pow(max(dot(normal, normalize(vec3(.34, .43, 1.))), 0.), 210.);
  sea += glint * vec3(1., .97, .86) * mix(.24, .1, deep);
  sea += smoothstep(.12, 1.1, height) * vec3(.16, .3, .27) * mix(.4, 1., open);
  sea *= mix(.82, 1., open);

  // Foam: a dense lip at the waterline, torn lace behind it, and a breaker rolling in.
  float foam = 0., tear = 0.;
  if (d < .62 && d > -.06 && deep < .99) {
    vec2 drift = here + slope * .06 + vec2(0., .012) * sin(uTime * .5);
    vec2 torn = drift + (vec2(noise(drift * 13.), noise(drift * 13. + 5.)) - .5) * .05;
    tear = fbm(drift * 9. + vec2(uTime * .03, 0.));
    float coarse = froth(torn * vec2(17., 21.)), fine = froth(torn * 46. + 3.);
    float lace = max(coarse, fine * .75);
    // Thick at the lip, thinning to lace, then to scattered threads.
    float cover = smoothstep(.3, .0, d) * .8 + smoothstep(.07, .0, d) * .7 + (tear - .5) * 1.15;
    foam = smoothstep(.52, .95, cover) + lace * smoothstep(.12, .62, cover);
    float phase = fract(uTime * .04);
    float roll = d - mix(.5, .1, phase) + (tear - .5) * .22;
    float crest = smoothstep(-.004, .008, roll) * smoothstep(.1, .0, roll) * smoothstep(.42, .6, fbm(here * 3.1 + floor(uTime * .04) * 5.));
    foam = max(foam, crest * sin(phase * 3.14159) * (.45 * smoothstep(.05, .0, roll) + lace));
    foam = clamp(foam, 0., 1.) * (1. - deep) * max(open, smoothstep(.09, .02, d));
  }
  sea = mix(sea, vec3(.93, .985, .975) * (.9 + .16 * tear), foam);

  color = vec4(mix(beach(land, d), sea, smoothstep(-w, w, d)), 1.);
}`

const dotVertex = `#version 300 es
layout(location = 0) in vec4 aDot; // x, y, opacity, warmth
uniform sampler2D uState;
uniform vec2 uGrid, uRes;
uniform float uRadius, uRatio, uShadow, uTime;
out float vAlpha, vWarm, vLift;
void main() {
  vec2 uv = vec2(aDot.x, uRes.y - aDot.y) / uRes, texel = 1.5 / uGrid;
  float h = texture(uState, uv).x;
  vec2 g = vec2(texture(uState, uv + vec2(texel.x, 0.)).x - texture(uState, uv - vec2(texel.x, 0.)).x,
                texture(uState, uv - vec2(0., texel.y)).x - texture(uState, uv + vec2(0., texel.y)).x);
  float bob = sin(uTime * 1.3 + aDot.x * .017 + aDot.y * .023);
  vec2 p = aDot.xy - clamp(g * 11., -16., 16.) + vec2(0., bob * uRadius * .22);
  p += uShadow * uRadius * vec2(.75, 1.15);
  gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., 0., 1.);
  vLift = clamp(h, -1., 1.);
  float r = uRadius * (1. + vLift * .32 + uShadow * .35) * mix(.72, 1., aDot.z);
  gl_PointSize = r * 2. * uRatio + 2.;
  vAlpha = aDot.z;
  vWarm = aDot.w;
}`

const dotFragment = `#version 300 es
precision highp float;
uniform float uShadow;
in float vAlpha, vWarm, vLift;
out vec4 color;
void main() {
  vec2 p = gl_PointCoord * 2. - 1.;
  float r = length(p), w = fwidth(r);
  if (uShadow > .5) {
    float a = smoothstep(1., .35, r) * .42 * vAlpha;
    color = vec4(vec3(0., .1, .12) * a, a);
    return;
  }
  float a = smoothstep(1., 1. - w * 1.6, r) * vAlpha;
  float shade = .5 + .5 * dot(p, vec2(.55, .8));
  vec3 base = mix(vec3(1.), vec3(1., .74, .27), vWarm);
  color = vec4(base * mix(1.03, .84, shade * shade) * (1. + vLift * .1) * a, a);
}`

export function createOcean(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null

  function program(vertex, fragment) {
    const p = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(p, shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(gl.getShaderInfoLog(shader))
    }
    gl.linkProgram(p)
    const uniforms = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '')
      uniforms[name] = gl.getUniformLocation(p, name)
    }
    return { p, u: uniforms }
  }
  function target(w, h, format, type) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null)
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR)
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE)
    const buffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { texture, buffer, w, h }
  }
  function release(t) {
    if (!t) return
    gl.deleteTexture(t.texture)
    gl.deleteFramebuffer(t.buffer)
  }

  const sim = program(fullscreen, simulate)
  const sea = program(fullscreen, water)
  const buoy = program(dotVertex, dotFragment)
  const empty = gl.createVertexArray()
  const dotArray = gl.createVertexArray()
  const dotBuffer = gl.createBuffer()
  gl.bindVertexArray(dotArray)
  gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)

  let width = 1, height = 1, ratio = 1, detail = 1
  let front, back, surface
  let owed = 0, shift = 0, scroll = null
  const splashes = []

  function resizeSurface() {
    release(surface)
    // Water is soft, so it renders near CSS resolution and is scaled up. Dots stay sharp.
    const k = detail * Math.min(1, Math.sqrt(1.8e6 / (width * height))) // cap the cost on very large windows
    surface = target(Math.ceil(width * k), Math.ceil(height * k), gl.RGBA8, gl.UNSIGNED_BYTE)
  }
  function draw(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.buffer : null)
    gl.viewport(0, 0, target ? target.w : canvas.width, target ? target.h : canvas.height)
  }

  return {
    get detail() { return detail },
    set detail(value) {
      detail = value
      resizeSurface()
    },
    resize() {
      width = canvas.clientWidth
      height = canvas.clientHeight
      ratio = Math.min(devicePixelRatio, 2)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      const cell = Math.max(3.5, Math.max(width, height) / 420)
      release(front)
      release(back)
      front = target(Math.ceil(width / cell), Math.ceil(height / cell), gl.RGBA16F, gl.HALF_FLOAT)
      back = target(front.w, front.h, gl.RGBA16F, gl.HALF_FLOAT)
      resizeSurface()
    },
    // A round splash, or a stroke when given a distance to travel.
    splash(x, y, radius, strength, toX = 0, toY = 0) {
      if (splashes.length < 60) splashes.push([x, y, radius, strength, toX, toY])
    },
    // state: time, shore (px), far (px, a second coast), deep (0 to 1),
    // scroll (px, for the water), page (px, for the sand),
    // calm [x, y, radius x, radius y]; dots: { data, count, radius } or null
    render(dt, state, dots) {
      if (scroll !== null) shift += state.scroll - scroll
      scroll = state.scroll
      gl.disable(gl.BLEND)
      gl.bindVertexArray(empty)
      gl.activeTexture(gl.TEXTURE0)

      owed = Math.min(owed + dt, STEP * 3)
      gl.useProgram(sim.p)
      while (owed >= STEP) {
        owed -= STEP
        const batch = splashes.splice(0, MAX_SPLASHES)
        gl.bindTexture(gl.TEXTURE_2D, front.texture)
        gl.uniform2f(sim.u.uGrid, front.w, front.h)
        gl.uniform2f(sim.u.uRes, width, height)
        gl.uniform1f(sim.u.uShift, Math.max(-height, Math.min(height, shift)))
        gl.uniform1i(sim.u.uCount, batch.length)
        if (batch.length) {
          gl.uniform4fv(sim.u.uSplash, batch.flatMap((s) => s.slice(0, 4)))
          gl.uniform2fv(sim.u.uStroke, batch.flatMap((s) => s.slice(4)))
        }
        shift = 0
        draw(back)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        ;[front, back] = [back, front]
      }

      gl.useProgram(sea.p)
      gl.bindTexture(gl.TEXTURE_2D, front.texture)
      gl.uniform2f(sea.u.uGrid, front.w, front.h)
      gl.uniform2f(sea.u.uRes, width, height)
      gl.uniform2f(sea.u.uTarget, surface.w, surface.h)
      gl.uniform1f(sea.u.uTime, state.time)
      gl.uniform1f(sea.u.uShore, state.shore)
      gl.uniform1f(sea.u.uFar, state.far)
      gl.uniform1f(sea.u.uPage, state.page)
      gl.uniform1f(sea.u.uDeep, state.deep)
      gl.uniform4fv(sea.u.uCalm, state.calm)
      gl.uniform1f(sea.u.uScroll, state.scroll)
      gl.uniform1f(sea.u.uScale, Math.max(520, Math.min(1000, Math.max(width, height) * 0.75)))
      draw(surface)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, surface.buffer)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, surface.w, surface.h, 0, 0, canvas.width, canvas.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)

      if (!dots) return
      draw(null)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.useProgram(buoy.p)
      gl.bindVertexArray(dotArray)
      gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, dots.data, gl.DYNAMIC_DRAW)
      gl.uniform2f(buoy.u.uGrid, front.w, front.h)
      gl.uniform2f(buoy.u.uRes, width, height)
      gl.uniform1f(buoy.u.uRadius, dots.radius)
      gl.uniform1f(buoy.u.uRatio, ratio)
      gl.uniform1f(buoy.u.uTime, state.time)
      for (const shadow of [1, 0]) {
        gl.uniform1f(buoy.u.uShadow, shadow)
        gl.drawArrays(gl.POINTS, 0, dots.count)
      }
    },
  }
}
