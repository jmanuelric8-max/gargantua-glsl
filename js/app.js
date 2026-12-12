import {
  VERTEX_SHADER,
  BLACKHOLE_FRAGMENT_SHADER,
  BRIGHT_PASS_SHADER,
  BLUR_SHADER,
  COMPOSITE_SHADER,
  createShaderProgram
} from './blackholeShader.js';

const PRESETS = {
  interstellar: { radius: 13.5, phi: 0.16 },
  horizon: { radius: 5.8, phi: 0.08 },
  polar: { radius: 15.0, phi: 1.28 }
};

const canvas = document.getElementById('bh-canvas');
const errorOverlay = document.getElementById('webgl-error');

const statDist = document.getElementById('stat-dist');
const statIncl = document.getElementById('stat-incl');
const statFps = document.getElementById('stat-fps');

const presetBtns = document.querySelectorAll('.preset-btn');
const rangeMass = document.getElementById('range-mass');
const valMass = document.getElementById('val-mass');
const rangeDoppler = document.getElementById('range-doppler');
const valDoppler = document.getElementById('val-doppler');
const rangeBloom = document.getElementById('range-bloom');
const valBloom = document.getElementById('val-bloom');

const btnAutorotate = document.getElementById('btn-autorotate');
const btnBloom = document.getElementById('btn-bloom');
const btnPause = document.getElementById('btn-pause');
const btnCapture = document.getElementById('btn-capture');

const gl = canvas.getContext('webgl2', {
  alpha: false,
  depth: false,
  stencil: false,
  antialias: false,
  preserveDrawingBuffer: true
});

if (!gl) {
  errorOverlay.textContent = 'Tu navegador o dispositivo no soporta WebGL2.';
  errorOverlay.classList.remove('hidden');
  throw new Error('WebGL2 no disponible');
}

const hasFloatFBO = Boolean(
  gl.getExtension('EXT_color_buffer_float') ||
  gl.getExtension('EXT_color_buffer_half_float')
);

const quadVao = gl.createVertexArray();
gl.bindVertexArray(quadVao);
const quadVbo = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

const programs = {
  blackhole: createShaderProgram(gl, VERTEX_SHADER, BLACKHOLE_FRAGMENT_SHADER),
  bright: createShaderProgram(gl, VERTEX_SHADER, BRIGHT_PASS_SHADER),
  blur: createShaderProgram(gl, VERTEX_SHADER, BLUR_SHADER),
  composite: createShaderProgram(gl, VERTEX_SHADER, COMPOSITE_SHADER)
};

function createFBO(w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const internalFmt = hasFloatFBO ? gl.RGBA16F : gl.RGBA8;
  const type = hasFloatFBO ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, gl.RGBA, type, null);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  return {
    texture: tex,
    fbo,
    width: w,
    height: h,
    attach(unit) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return unit;
    }
  };
}

let sceneFBO = null;
let brightFBO = null;
let blurFBO1 = null;
let blurFBO2 = null;

function initFramebuffers() {
  const w = canvas.width;
  const h = canvas.height;
  const bw = Math.max(2, Math.floor(w / 2));
  const bh = Math.max(2, Math.floor(h / 2));

  sceneFBO = createFBO(w, h);
  brightFBO = createFBO(bw, bh);
  blurFBO1 = createFBO(bw, bh);
  blurFBO2 = createFBO(bw, bh);
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const w = Math.max(2, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    initFramebuffers();
  }
}

function blit(target) {
  if (target) {
    gl.viewport(0, 0, target.width, target.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
  } else {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

const camState = {
  radius: 13.5,
  theta: 0.35,
  phi: 0.16,
  animTarget: null,
  autoRotate: true,
  dragging: false,
  lastX: 0,
  lastY: 0
};

const simParams = {
  schwarzschildR: 1.0,
  dopplerStrength: 0.75,
  bloomEnabled: true,
  bloomStrength: 0.7,
  paused: false,
  simTime: 0
};

// Eventos de cámara
canvas.addEventListener('pointerdown', (e) => {
  camState.dragging = true;
  camState.animTarget = null;
  camState.lastX = e.clientX;
  camState.lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
  if (!camState.dragging) return;
  const dx = e.clientX - camState.lastX;
  const dy = e.clientY - camState.lastY;
  camState.lastX = e.clientX;
  camState.lastY = e.clientY;

  camState.theta -= dx * 0.0065;
  camState.phi = Math.max(-1.35, Math.min(1.35, camState.phi + dy * 0.0065));
});

const stopDrag = () => { camState.dragging = false; };
canvas.addEventListener('pointerup', stopDrag);
canvas.addEventListener('pointercancel', stopDrag);

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    camState.animTarget = null;
    camState.radius = Math.max(4.2, Math.min(28.0, camState.radius + e.deltaY * 0.012));
  },
  { passive: false }
);

// Controles HUD
presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    presetBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const p = PRESETS[btn.dataset.preset];
    if (p) camState.animTarget = { ...p };
  });
});

rangeMass.addEventListener('input', (e) => {
  simParams.schwarzschildR = Number(e.target.value);
  valMass.textContent = `${simParams.schwarzschildR.toFixed(2)} Rs`;
});

rangeDoppler.addEventListener('input', (e) => {
  simParams.dopplerStrength = Number(e.target.value);
  valDoppler.textContent = simParams.dopplerStrength.toFixed(2);
});

rangeBloom.addEventListener('input', (e) => {
  simParams.bloomStrength = Number(e.target.value);
  valBloom.textContent = simParams.bloomStrength.toFixed(2);
});

btnAutorotate.addEventListener('click', () => {
  camState.autoRotate = !camState.autoRotate;
  btnAutorotate.classList.toggle('active', camState.autoRotate);
  btnAutorotate.textContent = camState.autoRotate ? 'Órbita: ON' : 'Órbita: OFF';
});

btnBloom.addEventListener('click', () => {
  simParams.bloomEnabled = !simParams.bloomEnabled;
  btnBloom.classList.toggle('active', simParams.bloomEnabled);
  btnBloom.textContent = simParams.bloomEnabled ? 'Bloom HDR: ON' : 'Bloom HDR: OFF';
});

function togglePause() {
  simParams.paused = !simParams.paused;
  btnPause.classList.toggle('active', simParams.paused);
  btnPause.textContent = simParams.paused ? 'Reanudar (Espacio)' : 'Pausar (Espacio)';
}

btnPause.addEventListener('click', togglePause);

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'BUTTON'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    togglePause();
  }
});

btnCapture.addEventListener('click', () => {
  renderPipeline();
  const link = document.createElement('a');
  link.download = `gargantua-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
});

window.addEventListener('resize', resizeCanvas);

function renderPipeline() {
  const cosPhi = Math.cos(camState.phi);
  const camX = camState.radius * cosPhi * Math.sin(camState.theta);
  const camY = camState.radius * Math.sin(camState.phi);
  const camZ = camState.radius * cosPhi * Math.cos(camState.theta);

  // Pasada 1: Raytracer Relativista -> sceneFBO
  gl.useProgram(programs.blackhole.program);
  const uBH = programs.blackhole.uniforms;
  gl.uniform2f(uBH.uResolution, sceneFBO.width, sceneFBO.height);
  gl.uniform1f(uBH.uTime, simParams.simTime);
  gl.uniform3f(uBH.uCamPos, camX, camY, camZ);
  gl.uniform3f(uBH.uCamTarget, 0.0, 0.0, 0.0);
  gl.uniform1f(uBH.uSchwarzschildR, simParams.schwarzschildR);
  gl.uniform1f(uBH.uDopplerStrength, simParams.dopplerStrength);
  blit(sceneFBO);

  if (simParams.bloomEnabled && simParams.bloomStrength > 0.01) {
    // Pasada 2: Extraer brillos HDR -> brightFBO
    gl.useProgram(programs.bright.program);
    const uBr = programs.bright.uniforms;
    gl.uniform1i(uBr.uTexture, sceneFBO.attach(0));
    gl.uniform1f(uBr.uThreshold, 0.65);
    blit(brightFBO);

    // Pasada 3: Blur Gaussiano separable (2 iteraciones H+V)
    gl.useProgram(programs.blur.program);
    const uBl = programs.blur.uniforms;
    let srcFBO = brightFBO;
    for (let i = 0; i < 2; i++) {
      gl.uniform1i(uBl.uTexture, srcFBO.attach(0));
      gl.uniform2f(uBl.uDirection, 1.0 / blurFBO1.width, 0.0);
      blit(blurFBO1);

      gl.uniform1i(uBl.uTexture, blurFBO1.attach(0));
      gl.uniform2f(uBl.uDirection, 0.0, 1.0 / blurFBO2.height);
      blit(blurFBO2);
      srcFBO = blurFBO2;
    }
  }

  // Pasada 4: Composición final + ACES Tone Mapping -> Pantalla
  gl.useProgram(programs.composite.program);
  const uComp = programs.composite.uniforms;
  gl.uniform1i(uComp.uScene, sceneFBO.attach(0));
  gl.uniform1i(uComp.uBloom, blurFBO2.attach(1));
  gl.uniform1f(
    uComp.uBloomStrength,
    simParams.bloomEnabled ? simParams.bloomStrength : 0.0
  );
  blit(null);
}

resizeCanvas();
let lastTime = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;

function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    statFps.textContent = String(Math.round(fpsFrames / fpsAcc));
    fpsAcc = 0;
    fpsFrames = 0;
  }

  if (!simParams.paused) {
    simParams.simTime += dt;
    if (camState.autoRotate && !camState.dragging) {
      camState.theta += dt * 0.14;
    }
  }

  // Transición suave hacia el preset seleccionado
  if (camState.animTarget) {
    const k = Math.min(1, dt * 4.5);
    camState.radius += (camState.animTarget.radius - camState.radius) * k;
    camState.phi += (camState.animTarget.phi - camState.phi) * k;
    if (
      Math.abs(camState.animTarget.radius - camState.radius) < 0.02 &&
      Math.abs(camState.animTarget.phi - camState.phi) < 0.002
    ) {
      camState.animTarget = null;
    }
  }

  statDist.textContent = `${(camState.radius / simParams.schwarzschildR).toFixed(1)} Rs`;
  statIncl.textContent = `${((camState.phi * 180) / Math.PI).toFixed(1)}°`;

  resizeCanvas();
  renderPipeline();
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);