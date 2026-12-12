/**
 * Gargantua GLSL — Raytracer Relativista + Post-Procesado Bloom HDR en GLSL ES 3.00
 */

export const VERTEX_SHADER = `#version 300 es
precision highp float;

in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const BLACKHOLE_FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec2 vUv;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uCamTarget;
uniform float uSchwarzschildR;
uniform float uDopplerStrength;

out vec4 fragColor;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float fbm(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    value += amp * noise3D(p);
    p = p * 2.05 + vec3(13.7, 7.3, 5.1);
    amp *= 0.5;
  }
  return value;
}

vec3 sampleStarfield(vec3 dir) {
  vec3 d = normalize(dir);
  vec3 col = vec3(0.004, 0.006, 0.012);

  float band = exp(-abs(d.y * 0.8 + d.x * 0.35) * 4.5);
  float nebula = fbm(d * 3.5);
  col += band * nebula * vec3(0.05, 0.08, 0.16);

  vec3 grid = floor(d * 210.0);
  float starChance = hash31(grid);
  if (starChance > 0.992) {
    vec3 cellCenter = (grid + 0.5) / 210.0;
    float dist = length(d - normalize(cellCenter)) * 210.0;
    float bright = smoothstep(0.45, 0.02, dist) * (starChance - 0.992) * 185.0;
    vec3 starTint = mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.82, 0.65), hash31(grid + 9.1));
    col += bright * starTint;
  }

  return col;
}

vec3 evaluateDiskHit(vec3 hitPos, vec3 rayDir, float rs) {
  float r = length(hitPos.xz);
  float innerR = rs * 2.25;
  float outerR = rs * 8.8;

  if (r < innerR || r > outerR) return vec3(0.0);

  float radialFade = smoothstep(innerR, innerR + rs * 0.6, r) *
                     (1.0 - smoothstep(outerR - rs * 2.4, outerR, r));

  float omega = 1.65 / pow(max(r, 0.5), 0.75);
  float rotAngle = uTime * omega;
  float cA = cos(rotAngle);
  float sA = sin(rotAngle);
  vec2 spun = vec2(
    hitPos.x * cA - hitPos.z * sA,
    hitPos.x * sA + hitPos.z * cA
  );

  float rings = 0.55 + 0.45 * sin(r * 4.2 - uTime * 0.8);
  float plasma = fbm(vec3(spun * 1.15, r * 0.7));
  float density = radialFade * smoothstep(0.22, 0.78, plasma * 0.85 + rings * 0.35);

  if (density <= 0.01) return vec3(0.0);

  vec3 diskVelDir = normalize(vec3(hitPos.z, 0.0, -hitPos.x));
  float beta = clamp(sqrt(rs / max(r, rs)) * 0.65, 0.0, 0.68);
  float cosTheta = dot(diskVelDir, -normalize(rayDir));
  float dopplerFactor = pow(clamp(1.0 + beta * cosTheta * uDopplerStrength, 0.25, 2.3), 2.3);

  float temp = clamp(1.0 - (r - innerR) / (outerR - innerR), 0.0, 1.0);
  vec3 coolCol = vec3(0.75, 0.18, 0.04);
  vec3 midCol = vec3(1.0, 0.56, 0.14);
  vec3 hotCol = vec3(1.0, 0.92, 0.78);
  vec3 baseCol = mix(coolCol, midCol, smoothstep(0.0, 0.55, temp));
  baseCol = mix(baseCol, hotCol, smoothstep(0.55, 1.0, temp));

  vec3 blueShift = vec3(0.78, 0.90, 1.0);
  baseCol = mix(baseCol, blueShift * 1.35, clamp((dopplerFactor - 1.0) * 0.45, 0.0, 0.65));

  // Radiancia HDR (> 1.0) para alimentar el Bloom
  return baseCol * density * dopplerFactor * 1.75;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

  vec3 forward = normalize(uCamTarget - uCamPos);
  vec3 right = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, forward);

  vec3 pos = uCamPos;
  vec3 vel = normalize(forward * 1.35 + right * uv.x + up * uv.y);

  float rs = uSchwarzschildR;
  vec3 accumColor = vec3(0.0);
  float transmittance = 1.0;
  bool captured = false;
  float minR = 100.0;

  vec3 hVec = cross(pos, vel);
  float h2 = dot(hVec, hVec);

  for (int i = 0; i < 128; i++) {
    float r = length(pos);
    minR = min(minR, r);

    if (r <= rs * 1.02) {
      captured = true;
      break;
    }

    if (r > 42.0 && dot(pos, vel) > 0.0) {
      break;
    }

    float dt = clamp(0.055 * (r - rs * 0.8), 0.032, 0.65);
    float invR5 = 1.0 / (r * r * r * r * r);
    vec3 acc = (-1.5 * rs * h2 * invR5) * pos;

    vec3 prevPos = pos;
    vel = normalize(vel + acc * dt);
    pos += vel * dt;

    if ((prevPos.y > 0.0 && pos.y <= 0.0) || (prevPos.y < 0.0 && pos.y >= 0.0)) {
      float tCross = prevPos.y / (prevPos.y - pos.y);
      vec3 hitPos = mix(prevPos, pos, tCross);
      vec3 diskLight = evaluateDiskHit(hitPos, vel, rs);
      float alpha = clamp(length(diskLight) * 0.62, 0.0, 0.92);
      accumColor += transmittance * diskLight;
      transmittance *= (1.0 - alpha);
      if (transmittance < 0.02) break;
    }
  }

  if (!captured) {
    accumColor += transmittance * sampleStarfield(vel);
    // Anillo de Fotones brillante justo fuera del horizonte (esfera de fotones 1.5 * Rs)
    float photonRing = exp(-abs(minR - rs * 1.48) * 14.0);
    accumColor += transmittance * photonRing * vec3(1.0, 0.72, 0.42) * 0.85;
  }

  fragColor = vec4(accumColor, 1.0);
}
`;

export const BRIGHT_PASS_SHADER = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
uniform sampler2D uTexture;
uniform float uThreshold;

out vec4 fragColor;

void main() {
  vec3 c = texture(uTexture, vUv).rgb;
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float contrib = max(0.0, lum - uThreshold) / max(lum, 0.0001);
  fragColor = vec4(c * contrib, 1.0);
}
`;

export const BLUR_SHADER = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
uniform sampler2D uTexture;
uniform vec2 uDirection;

out vec4 fragColor;

void main() {
  vec3 result = texture(uTexture, vUv).rgb * 0.227027;
  result += texture(uTexture, vUv + uDirection * 1.384615).rgb * 0.316216;
  result += texture(uTexture, vUv - uDirection * 1.384615).rgb * 0.316216;
  result += texture(uTexture, vUv + uDirection * 3.230769).rgb * 0.070270;
  result += texture(uTexture, vUv - uDirection * 3.230769).rgb * 0.070270;
  fragColor = vec4(result, 1.0);
}
`;

export const COMPOSITE_SHADER = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomStrength;

out vec4 fragColor;

void main() {
  vec3 sceneCol = texture(uScene, vUv).rgb;
  vec3 bloomCol = texture(uBloom, vUv).rgb;
  vec3 hdr = sceneCol + bloomCol * uBloomStrength;

  // Tone mapping fílmico ACES
  vec3 mapped = (hdr * (2.51 * hdr + 0.03)) /
                (hdr * (2.43 * hdr + 0.59) + 0.14);
  mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));

  // Viñeta cinemática sutil
  float dist = length(vUv - 0.5);
  mapped *= smoothstep(0.95, 0.35, dist) * 0.16 + 0.84;

  fragColor = vec4(mapped, 1.0);
}
`;

export function createShaderProgram(gl, vertexSrc, fragmentSrc) {
  const compile = (type, src) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src.trimStart());
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`GLSL Error: ${msg}`);
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vertexSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`GLSL Link Error: ${gl.getProgramInfoLog(program)}`);
  }

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i).name;
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}