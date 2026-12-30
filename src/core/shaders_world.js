// ============================================================================
// src/core/shaders_world.js — Custom GLSL World Shaders
// Perpetual Twilight Sky Dome (Rayleigh/Mie + missing southern constellation +
// Heart of Light), 5-biome triplanar slope-blended terrain, 6-octave Gerstner
// Ocean with scalable planar reflection & foam, GPU-instanced wind/trample grass.
// ============================================================================

import * as THREE from 'three';

export const HEART_OF_LIGHT_POS = new THREE.Vector3(0, 520, -60);

// Six Gerstner octaves shared verbatim between GPU vertex shader and CPU buoyancy.
export const GERSTNER_WAVES = Object.freeze([
  Object.freeze({ dx: 0.9806, dz: 0.1961, amplitude: 1.15, wavelength: 92.0, q: 0.55, speed: 1.0 }),
  Object.freeze({ dx: -0.3714, dz: 0.9285, amplitude: 0.72, wavelength: 54.0, q: 0.50, speed: 1.07 }),
  Object.freeze({ dx: 0.8, dz: -0.6, amplitude: 0.42, wavelength: 31.0, q: 0.45, speed: 1.13 }),
  Object.freeze({ dx: -0.7071, dz: -0.7071, amplitude: 0.24, wavelength: 17.5, q: 0.40, speed: 1.21 }),
  Object.freeze({ dx: 0.3015, dz: 0.9535, amplitude: 0.13, wavelength: 9.2, q: 0.35, speed: 1.33 }),
  Object.freeze({ dx: -0.9682, dz: 0.2504, amplitude: 0.07, wavelength: 4.8, q: 0.30, speed: 1.45 })
]);

const GRAVITY = 9.8;

// Exact CPU twin of the GPU Gerstner wave height function for skiff buoyancy.
export function gerstnerHeight(x, z, time) {
  let y = 0;
  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const c = Math.sqrt(GRAVITY / k) * w.speed;
    const f = k * (w.dx * x + w.dz * z - c * time);
    y += w.amplitude * Math.sin(f);
  }
  return y;
}

export function createWorldUniforms() {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.16, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(0xe0b276) },
    uAmbientColor: { value: new THREE.Color(0x3d5680) },
    uFogColor: { value: new THREE.Color(0x1e2c40) },
    uFogDensity: { value: 0.0 },
    uSkyPhase: { value: 0.32 },
    uHeartPos: { value: HEART_OF_LIGHT_POS.clone() },
    uHeartDir: { value: new THREE.Vector3(0, 0.3, -0.95).normalize() },
    uHeartIntensity: { value: 0.55 },
    uWindDir: { value: new THREE.Vector2(0.8, 0.6).normalize() },
    uWindStrength: { value: 0.55 },
    uPlayerPos: { value: new THREE.Vector3(-1180, 20, -340) },
    uImpulsePos: { value: new THREE.Vector3(0, -9999, 0) },
    uImpulseStrength: { value: 0 },
    uEchoOrigin: { value: new THREE.Vector3(-1180, 20, -340) },
    uEchoRadius: { value: 0 },
    uEchoStrength: { value: 0 },
    uEchoPulse: { value: 0 },
    uAlbedoAtlas: { value: null },
    uNormalAtlas: { value: null },
    uOrmAtlas: { value: null },
    uHeightMap: { value: null },
    uReflectionMap: { value: null },
    uReflectionMatrix: { value: new THREE.Matrix4() },
    uReflectionStrength: { value: 1.0 }
  };
}

// Shared GLSL helpers: hash/value noise, fog, echo grading, atlas sampling.
const GLSL_COMMON = /* glsl */`
float kbsHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float kbsHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float kbsNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = kbsHash21(i);
  float b = kbsHash21(i + vec2(1.0, 0.0));
  float c = kbsHash21(i + vec2(0.0, 1.0));
  float d = kbsHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float kbsFbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * kbsNoise2(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}
vec3 kbsApplyFog(vec3 color, vec3 worldPos, vec3 camPos, vec3 fogColor, float density) {
  float d = distance(worldPos, camPos);
  // Valleys hold more twilight mist; high ridges and the Heart Spire stay clear.
  float heightFactor = exp(-max((worldPos.y + camPos.y) * 0.5 - 20.0, 0.0) * 0.0022);
  float f = 1.0 - exp(-density * density * d * d * (0.65 + 0.35 * heightFactor));
  return color;
}
`;

const GLSL_ECHO = /* glsl */`
uniform float uTime;
uniform vec3 uEchoOrigin;
uniform float uEchoRadius;
uniform float uEchoStrength;
uniform float uEchoPulse;
vec3 kbsApplyEcho(vec3 color, vec3 worldPos, vec3 normal, vec3 viewDir, float ancientMask) {
  float dist = distance(worldPos, uEchoOrigin);
  float inside = 1.0 - smoothstep(uEchoRadius - 4.0, uEchoRadius + 1.5, dist);
  float echoActive = uEchoStrength * inside;
  float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 indigo = mix(vec3(0.028, 0.038, 0.105), vec3(0.14, 0.21, 0.38), clamp(lum * 1.45, 0.0, 1.0));
  vec3 graded = mix(color, indigo, echoActive * 0.84);
  float fres = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
  float shimmer = 0.5 + 0.5 * sin(worldPos.y * 3.4 - uTime * 5.2 + worldPos.x * 0.31 + worldPos.z * 0.27);
  vec3 ancient = mix(vec3(0.26, 0.88, 1.0), vec3(1.0, 0.78, 0.34), shimmer) * (0.45 + fres * 1.75);
  graded += ancient * echoActive * clamp(ancientMask + fres * 0.22, 0.0, 1.6);
  float shellD = (dist - uEchoRadius) / 2.6;
  float shell = exp(-shellD * shellD) * uEchoPulse;
  graded += mix(vec3(0.32, 0.90, 1.0), vec3(1.0, 0.76, 0.32), fres) * shell * 2.0;
  return graded;
}
`;

const GLSL_ATLAS = /* glsl */`
uniform sampler2D uAlbedoAtlas;
uniform sampler2D uNormalAtlas;
uniform sampler2D uOrmAtlas;
vec4 kbsSampleAtlas(sampler2D tex, int idx, vec2 uv) {
  vec2 tile = vec2(0.3333333, 0.5);
  vec2 off = vec2(0.0, 0.0);
  if (idx == 0) off = vec2(0.0, 0.0);
  else if (idx == 1) off = vec2(1.0, 0.0);
  else if (idx == 2) off = vec2(2.0, 0.0);
  else if (idx == 3) off = vec2(0.0, 1.0);
  else off = vec2(1.0, 1.0);
  // Gradients from continuous pre-fract UVs: never explode at tile wraps,
  // while distant pixels still select coarse mips naturally (no moire).
  vec2 scaled = uv * 0.92;
  vec2 dx = dFdx(scaled) * tile;
  vec2 dy = dFdy(scaled) * tile;
  vec2 t = fract(uv) * 0.92 + 0.04;
  return textureGrad(tex, (t + off) * tile, dx, dy);
}
vec4 kbsTriplanar(sampler2D tex, int idx, vec3 wp, vec3 n, float scale) {
  vec3 b = pow(abs(n), vec3(4.0));
  b /= max(b.x + b.y + b.z, 0.0001);
  vec4 sx = kbsSampleAtlas(tex, idx, wp.zy * scale);
  vec4 sy = kbsSampleAtlas(tex, idx, wp.xz * scale);
  vec4 sz = kbsSampleAtlas(tex, idx, wp.xy * scale);
  return sx * b.x + sy * b.y + sz * b.z;
}
`;

// ---------------------------------------------------------------------------
// 1. Perpetual Twilight Sky Dome
// ---------------------------------------------------------------------------
export function createSkyMaterial(shared) {
  return new THREE.ShaderMaterial({
    name: 'KBS_PerpetualTwilightSky',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTime: shared.uTime,
      uSunDir: shared.uSunDir,
      uSunColor: shared.uSunColor,
      uSkyPhase: shared.uSkyPhase,
      uHeartDir: shared.uHeartDir,
      uHeartIntensity: shared.uHeartIntensity
    },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSkyPhase;
      uniform vec3 uHeartDir;
      uniform float uHeartIntensity;
      ${GLSL_COMMON}

      void main() {
        vec3 dir = normalize(vDir);
        float elev = clamp(dir.y, -1.0, 1.0);
        float cycle = fract(uSkyPhase);
        float night = smoothstep(0.58, 0.92, cycle) * (1.0 - smoothstep(0.95, 1.0, cycle));
        float dusk = smoothstep(0.32, 0.65, cycle) * (1.0 - night);

        // Three-stop twilight-to-starry gradient: zenith -> mid-sky -> horizon.
        vec3 zenithDawn = vec3(0.020, 0.034, 0.082);
        vec3 zenithDusk = vec3(0.024, 0.018, 0.060);
        vec3 zenithNight = vec3(0.004, 0.008, 0.024);
        vec3 zenith = mix(zenithDawn, zenithDusk, dusk);
        zenith = mix(zenith, zenithNight, night);

        vec3 midDawn = vec3(0.052, 0.072, 0.135);
        vec3 midDusk = vec3(0.082, 0.052, 0.125);
        vec3 midNight = vec3(0.010, 0.017, 0.042);
        vec3 midSky = mix(midDawn, midDusk, dusk);
        midSky = mix(midSky, midNight, night);

        vec3 horizonDawn = vec3(0.115, 0.130, 0.185);
        vec3 horizonDusk = vec3(0.205, 0.112, 0.072);
        vec3 horizonNight = vec3(0.024, 0.034, 0.066);
        vec3 horizon = mix(horizonDawn, horizonDusk, dusk);
        horizon = mix(horizon, horizonNight, night);

        float ePos = max(elev, 0.0);
        vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.24, ePos));
        col = mix(col, zenith, smoothstep(0.18, 0.85, ePos));

        // Mie forward scattering: restrained amber dusk halo, never white glare.
        float mu = max(dot(dir, normalize(uSunDir)), 0.0);
        float mie = pow(mu, 8.0) * 0.11 + pow(mu, 72.0) * 0.38;
        vec3 mieTint = mix(vec3(0.85, 0.48, 0.22), uSunColor, 0.35);
        col += mieTint * mie * (1.0 - night * 0.78) * (0.35 + exp(-ePos * 5.0) * 0.45);

        // Subtle high-altitude cirrus only well above the horizon (no haze bands).
        float highCloudMask = smoothstep(0.15, 0.40, elev);
        if (highCloudMask > 0.001) {
          vec2 cloudUv = dir.xz / max(elev, 0.15) * vec2(0.42, 1.15) + vec2(uTime * 0.0035, uTime * 0.0015);
          float clouds = kbsFbm(cloudUv * 1.5 + kbsFbm(cloudUv * 2.7) * 0.35);
          float wisps = smoothstep(0.56, 0.84, clouds);
          float veil = wisps * highCloudMask * 0.13;
          vec3 cloudCol = mix(vec3(0.065, 0.080, 0.145), mieTint * 0.62, mu * 0.55 + 0.15);
          col = mix(col, cloudCol, veil);
        }

        // Seam-free 3D lattice point stars (no atan branch cut, no pole pinching),
        // preserving the intentional starless void over Zahir.
        vec3 gapCenter = normalize(vec3(0.06, 0.43, 0.90));
        float ang = acos(clamp(dot(dir, gapCenter), -1.0, 1.0));
        float voidMask = smoothstep(0.20, 0.31, ang);
        float horizonMask = smoothstep(0.035, 0.24, elev);
        vec3 starCol = vec3(0.0);
        for (int layer = 0; layer < 2; layer++) {
          float scale = layer == 0 ? 130.0 : 205.0;
          vec3 p = dir * scale;
          vec3 cell = floor(p);
          vec3 rnd = vec3(
            kbsHash31(cell + 11.7 + float(layer) * 37.0),
            kbsHash31(cell + 27.3 + float(layer) * 53.0),
            kbsHash31(cell + 41.9 + float(layer) * 19.0)
          );
          float r = kbsHash31(cell + 63.1 + float(layer) * 71.0);
          float threshold = layer == 0 ? 0.972 : 0.988;
          float present = step(threshold, r);
          vec3 center = vec3(0.30) + rnd * 0.40;
          vec3 local = fract(p) - center;
          float d2 = dot(local, local);
          float core = exp(-d2 * (layer == 0 ? 95.0 : 145.0));
          float twinkle = 0.80 + 0.20 * sin(uTime * (1.4 + r * 3.5) + rnd.x * 40.0);
          vec3 tint = mix(vec3(0.74, 0.85, 1.0), vec3(1.0, 0.86, 0.66), rnd.y);
          float bright = layer == 0 ? (1.15 + rnd.z * 0.85) : 0.55;
          starCol += tint * (present * core * twinkle * bright);
        }
        col += starCol * (horizonMask * voidMask * (0.24 + night * 1.15 + dusk * 0.34));

        // Haunting faint violet rim around the starless gap.
        float rimD = (ang - 0.265) / 0.035;
        col += vec3(0.04, 0.025, 0.07) * exp(-rimD * rimD) * horizonMask * 0.5;

        // Distant Heart of Light (قلب النور) beacon above Arcadia's Spire.
        float hDot = max(dot(dir, normalize(uHeartDir)), 0.0);
        float flicker = 0.86 + 0.10 * sin(uTime * 3.3) + 0.05 * sin(uTime * 11.7);
        float core = pow(hDot, 14000.0) * 2.6;
        float prism = pow(hDot, 420.0) * 0.55;
        float halo = pow(hDot, 46.0) * 0.14;
        float rays = pow(hDot, 130.0) * (0.5 + 0.5 * sin(atan(dir.x, dir.z) * 12.0 + uTime * 0.35)) * 0.16;
        vec3 heartCol = mix(vec3(1.0, 0.80, 0.36), vec3(0.42, 0.92, 1.0), 0.38 + 0.2 * sin(uTime * 1.4));
        col += heartCol * (core + prism + halo + rays) * uHeartIntensity * flicker;

        // Crisp horizon falloff into deep night ground tone below elev = 0 (no haze).
        vec3 under = mix(horizon * 0.52, vec3(0.010, 0.014, 0.028), smoothstep(0.0, 0.22, -elev));
        col = mix(under, col, smoothstep(-0.025, 0.02, elev));
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 2. Five-Biome Triplanar Slope-Blended Terrain
// ---------------------------------------------------------------------------
export function createTerrainMaterial(shared, options = {}) {
  const horizonClip = !!options.horizonClip;
  return new THREE.ShaderMaterial({
    name: horizonClip ? 'KBS_DistantHorizonTerrain' : 'KBS_FiveBiomeTriplanarTerrain',
    defines: horizonClip ? { KBS_HORIZON_CLIP: 1 } : {},
    uniforms: {
      ...shared,
      uTileScale: { value: 0.085 },
      uHorizonBounds: { value: options.bounds || new THREE.Vector4(-2000, -2000, 2000, 2000) }
    },
    vertexShader: /* glsl */`
      attribute vec4 aBiome;
      attribute float aRoad;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec4 vBiome;
      varying float vRoad;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vBiome = aBiome;
        vRoad = aRoad;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec4 vBiome;
      varying float vRoad;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTileScale;
      uniform vec4 uHorizonBounds;
      ${GLSL_COMMON}
      ${GLSL_ECHO}
      ${GLSL_ATLAS}

      void main() {
        #ifdef KBS_HORIZON_CLIP
          if (vWorldPos.x > uHorizonBounds.x && vWorldPos.x < uHorizonBounds.z &&
              vWorldPos.z > uHorizonBounds.y && vWorldPos.z < uHorizonBounds.w) discard;
        #endif
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float camDist = length(cameraPosition - vWorldPos);
        float detailFade = 1.0 - smoothstep(45.0, 340.0, camDist);
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);
        float road = clamp(vRoad, 0.0, 1.0);

        float w0 = clamp(vBiome.x, 0.0, 1.0);
        float w1 = clamp(vBiome.y, 0.0, 1.0);
        float w2 = clamp(vBiome.z, 0.0, 1.0);
        float w3 = clamp(vBiome.w, 0.0, 1.0);
        float w4 = clamp(1.0 - (w0 + w1 + w2 + w3), 0.0, 1.0);
        float total = w0 + w1 + w2 + w3 + w4 + 0.00001;
        w0 /= total; w1 /= total; w2 /= total; w3 /= total; w4 /= total;

        // Constant world-space texel scale (slope-scaled UVs shimmer on hills).
        float scale = uTileScale;
        vec3 albedo = vec3(0.0);
        vec3 nTs = vec3(0.0);
        vec4 orm = vec4(0.0);
        if (w0 > 0.001) { albedo += kbsTriplanar(uAlbedoAtlas, 0, vWorldPos, N, scale).rgb * w0; nTs += kbsTriplanar(uNormalAtlas, 0, vWorldPos, N, scale).rgb * w0; orm += kbsTriplanar(uOrmAtlas, 0, vWorldPos, N, scale) * w0; }
        if (w1 > 0.001) { albedo += kbsTriplanar(uAlbedoAtlas, 1, vWorldPos, N, scale * 0.9).rgb * w1; nTs += kbsTriplanar(uNormalAtlas, 1, vWorldPos, N, scale * 0.9).rgb * w1; orm += kbsTriplanar(uOrmAtlas, 1, vWorldPos, N, scale * 0.9) * w1; }
        if (w2 > 0.001) { albedo += kbsTriplanar(uAlbedoAtlas, 2, vWorldPos, N, scale * 1.2).rgb * w2; nTs += kbsTriplanar(uNormalAtlas, 2, vWorldPos, N, scale * 1.2).rgb * w2; orm += kbsTriplanar(uOrmAtlas, 2, vWorldPos, N, scale * 1.2) * w2; }
        if (w3 > 0.001) { albedo += kbsTriplanar(uAlbedoAtlas, 3, vWorldPos, N, scale).rgb * w3; nTs += kbsTriplanar(uNormalAtlas, 3, vWorldPos, N, scale).rgb * w3; orm += kbsTriplanar(uOrmAtlas, 3, vWorldPos, N, scale) * w3; }
        if (w4 > 0.001) { albedo += kbsTriplanar(uAlbedoAtlas, 4, vWorldPos, N, scale * 0.75).rgb * w4; nTs += kbsTriplanar(uNormalAtlas, 4, vWorldPos, N, scale * 0.75).rgb * w4; orm += kbsTriplanar(uOrmAtlas, 4, vWorldPos, N, scale * 0.75) * w4; }

        // --- Slope/road/elevation splatting (prevents stretched grass on cliffs) ---
        float cliffMask = smoothstep(0.72, 0.84, slope); // steep => cliff rock
        float gentleMask = 1.0 - smoothstep(0.18, 0.30, slope); // walkable gentle slopes
        float roadCore = smoothstep(0.18, 0.70, road);
        float roadEdge = smoothstep(0.02, 0.25, road) * (1.0 - roadCore);

        // Richer grass/meadow on gentle slopes (lift dark/muddy response).
        vec3 meadow = albedo * vec3(1.18, 1.24, 1.05) + vec3(0.03, 0.05, 0.02);
        float meadowNoise = kbsNoise2(vWorldPos.xz * 0.035) * 0.5 + kbsNoise2(vWorldPos.xz * 0.12) * 0.5;
        meadow *= 0.92 + meadowNoise * 0.20;
        albedo = mix(albedo, meadow, gentleMask * (1.0 - road) * (0.35 + w0 * 0.35 + w4 * 0.15));

        // Cliff rock on steep slopes (grey/brown, no grass stretch).
        vec3 cliffRock = vec3(0.34, 0.31, 0.28) * (0.75 + kbsNoise2(vWorldPos.xz * 0.06) * 0.35);
        cliffRock = mix(cliffRock, vec3(0.46, 0.42, 0.38), w1 * 0.55);
        cliffRock = mix(cliffRock, vec3(0.52, 0.40, 0.30), w2 * 0.35);
        albedo = mix(albedo, cliffRock, cliffMask * (1.0 - roadCore * 0.85));

        // Warm packed dirt/cobble roads, visible from afar.
        vec3 roadColor = vec3(0.46, 0.36, 0.26) * (0.82 + kbsNoise2(vWorldPos.xz * 0.18) * 0.22);
        roadColor += vec3(0.05, 0.04, 0.03) * sin(vWorldPos.x * 0.8 + vWorldPos.z * 0.6);
        albedo = mix(albedo, roadColor, clamp(roadCore * 0.92 + roadEdge * 0.35, 0.0, 0.95));

        // Soft gradual snowline only at high elevations.
        float snowLine = smoothstep(210.0, 290.0, vWorldPos.y) * (0.45 + w1 * 0.75);
        snowLine *= smoothstep(0.55, 0.85, N.y);
        snowLine *= (1.0 - roadCore * 0.9);
        albedo = mix(albedo, vec3(0.84, 0.90, 0.96), clamp(snowLine, 0.0, 0.88));

        // Distance-attenuated micro normal perturbation kills distant hill moire.
        N = normalize(N + (nTs * 2.0 - 1.0) * (0.20 * detailFade));
        float strata = 0.5 + 0.5 * sin(vWorldPos.y * 0.22 + kbsFbm(vWorldPos.xz * 0.03) * 3.0);
        albedo *= mix(1.0, 0.82 + strata * 0.24, smoothstep(0.28, 0.75, slope) * detailFade);
        // Low-frequency world color patches replace micro contrast at range.
        float macro = kbsNoise2(vWorldPos.xz * 0.011) * 0.65 + kbsNoise2(vWorldPos.xz * 0.037) * 0.35;
        albedo *= (0.92 + macro * 0.22) * (0.95 + orm.b * 0.12);

        float ndl = max(dot(N, normalize(uSunDir)), 0.0);
        float wrap = clamp((dot(N, normalize(uSunDir)) + 0.45) / 1.45, 0.0, 1.0);
        // Brighter, readable daylight fill (fix dark/muddy valleys).
        vec3 fillDir = normalize(vec3(-uSunDir.x, 0.65, -uSunDir.z));
        float counterFill = max(dot(N, fillDir), 0.0);
        vec3 diffuse = albedo * (
          uAmbientColor * (0.95 + 0.40 * N.y + counterFill * 0.34) +
          uSunColor * wrap * 1.45
        );
        vec3 H = normalize(normalize(uSunDir) + V);
        float roadSpecBoost = roadCore * 0.25;
        float spec = pow(max(dot(N, H), 0.0), mix(10.0, 90.0, 1.0 - orm.r)) * (0.10 + orm.g * 0.55 + roadSpecBoost) * ndl * mix(0.18, 1.0, detailFade);
        vec3 color = diffuse + uSunColor * spec;

        // Specular micro-sparkle strictly near camera on snowdrifts & star-sand.
        float sparkleCell = kbsHash21(floor(vWorldPos.xz * 5.0));
        float sparkleNear = 1.0 - smoothstep(12.0, 55.0, camDist);
        float sparkle = pow(sparkleCell, 28.0) * (w1 + w2) * max(dot(N, V), 0.0) * 1.2 * sparkleNear;
        color += mix(vec3(0.72, 0.90, 1.0), vec3(1.0, 0.84, 0.52), w2 / max(w1 + w2, 0.001)) * sparkle;

        color += albedo * orm.a * vec3(0.45, 0.85, 1.0) * 0.45;
        float ancientMask = orm.a * 1.2 + smoothstep(0.35, 0.8, slope) * 0.12;
        color = kbsApplyEcho(color, vWorldPos, N, V, ancientMask);
        color = kbsApplyFog(color, vWorldPos, cameraPosition, uFogColor, uFogDensity);
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 3. Six-Octave Gerstner Ocean + Scalable Planar Reflection & Foam
// ---------------------------------------------------------------------------
function buildGerstnerGLSL() {
  const parts = [];
  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const k = (Math.PI * 2) / w.wavelength;
    const c = Math.sqrt(GRAVITY / k) * w.speed;
    parts.push(`  gerstner(vec2(${w.dx.toFixed(5)}, ${w.dz.toFixed(5)}), ${w.amplitude.toFixed(5)}, ${w.q.toFixed(5)}, ${k.toFixed(6)}, ${c.toFixed(6)}, xz, uTime, disp, tangent, binormal);`);
  }
  return parts.join('\n');
}

export function createOceanMaterial(shared) {
  return new THREE.ShaderMaterial({
    name: 'KBS_GerstnerOcean',
    transparent: false,
    side: THREE.FrontSide,
    uniforms: {
      ...shared,
      uSeaLevel: { value: 0 },
      uReflectionMap: shared.uReflectionMap,
      uReflectionMatrix: shared.uReflectionMatrix,
      uReflectionStrength: shared.uReflectionStrength
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uSeaLevel;
      uniform mat4 uReflectionMatrix;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec4 vReflectCoord;
      varying float vCrest;

      void gerstner(vec2 dir, float amp, float q, float k, float c, vec2 xz, float time,
                    inout vec3 disp, inout vec3 tangent, inout vec3 binormal) {
        float f = k * (dot(dir, xz) - c * time);
        float s = sin(f);
        float co = cos(f);
        disp.x += q * amp * dir.x * co;
        disp.y += amp * s;
        disp.z += q * amp * dir.y * co;
        tangent += vec3(-q * k * amp * dir.x * dir.x * s, k * amp * dir.x * co, -q * k * amp * dir.x * dir.y * s);
        binormal += vec3(-q * k * amp * dir.x * dir.y * s, k * amp * dir.y * co, -q * k * amp * dir.y * dir.y * s);
      }

      void main() {
        vec3 base = (modelMatrix * vec4(position, 1.0)).xyz;
        vec2 xz = base.xz;
        vec3 disp = vec3(0.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);
        vec3 binormal = vec3(0.0, 0.0, 1.0);
${buildGerstnerGLSL()}
        vec3 worldPos = vec3(base.x + disp.x, uSeaLevel + disp.y, base.z + disp.z);
        vNormal = normalize(cross(binormal, tangent));
        vWorldPos = worldPos;
        vCrest = clamp(disp.y * 0.35 + 0.5, 0.0, 1.0);
        vReflectCoord = uReflectionMatrix * vec4(worldPos, 1.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec4 vReflectCoord;
      varying float vCrest;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uSeaLevel;
      uniform sampler2D uHeightMap;
      uniform sampler2D uReflectionMap;
      uniform float uReflectionStrength;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      ${GLSL_COMMON}
      ${GLSL_ECHO}

      float terrainHeightAt(vec2 xz) {
        vec2 uv = clamp((xz + 2000.0) / 4000.0, 0.0, 1.0);
        return texture2D(uHeightMap, uv).r * 640.0 - 120.0;
      }

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float depth = max(0.0, uSeaLevel - terrainHeightAt(vWorldPos.xz));

        // Beer-Lambert twilight teal-to-abyssal absorption: deep navy / indigo.
        vec3 shallow = vec3(0.032, 0.105, 0.145);
        vec3 abyss = vec3(0.006, 0.014, 0.038);
        vec3 water = mix(abyss, shallow, exp(-depth * 0.075));
        water *= vec3(0.55, 0.68, 0.92);

        // Restrained planar reflection with Schlick Fresnel + ripple distortion.
        vec2 ripple = vec2(
          kbsFbm(vWorldPos.xz * 0.22 + vec2(uTime * 0.35, 0.0)),
          kbsFbm(vWorldPos.xz * 0.22 - vec2(0.0, uTime * 0.31))
        ) - 0.5;
        vec2 ruv = vReflectCoord.xy / max(vReflectCoord.w, 0.0001) + ripple * 0.032;
        vec3 reflection = texture2D(uReflectionMap, clamp(ruv, 0.002, 0.998)).rgb;
        // Cap HDR sky highlights and cool the reflection so water never washes white.
        reflection = min(reflection, vec3(0.75)) * vec3(0.30, 0.42, 0.66);
        float f0 = 0.02;
        float fresnel = f0 + (1.0 - f0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 color = mix(water, reflection, clamp(fresnel * 0.55 * uReflectionStrength, 0.0, 0.42));

        // Subdued amber glint on the 6-octave Gerstner surface.
        vec3 H = normalize(normalize(uSunDir) + V);
        float glint = pow(max(dot(N, H), 0.0), 220.0) * 0.24;
        color += uSunColor * glint;

        // Animated coastal shoreline foam + wave crest froth (dim moonlit slate).
        float shore = 1.0 - smoothstep(0.0, 5.5, depth);
        float foamNoise = kbsFbm(vWorldPos.xz * 0.42 + uWindDir * uTime * (0.25 + uWindStrength * 0.5));
        float foam = smoothstep(0.42, 0.78, shore * 0.65 + foamNoise * 0.55 + vCrest * 0.22);
        foam *= (1.0 - smoothstep(14.0, 26.0, depth));
        color = mix(color, vec3(0.22, 0.30, 0.38), clamp(foam * 0.34, 0.0, 0.38));

        color = kbsApplyEcho(color, vWorldPos, N, V, 0.04 + foam * 0.2);
        color = kbsApplyFog(color, vWorldPos, cameraPosition, uFogColor, uFogDensity);
        gl_FragColor = vec4(color, 1.0);
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 4. GPU-Instanced Wind-Swaying / Trampled Grass & Backlit Canopy
// ---------------------------------------------------------------------------
export function createGrassMaterial(shared) {
  return new THREE.ShaderMaterial({
    name: 'KBS_InstancedGrassWindTrample',
    side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uGrassTint: { value: new THREE.Color(0x4b7450) }
    },
    vertexShader: /* glsl */`
      attribute vec3 aBladeData; // x: phase, y: tint variation, z: height scale
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      uniform vec3 uPlayerPos;
      uniform vec3 uImpulsePos;
      uniform float uImpulseStrength;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vHeight;
      varying float vTint;
      ${GLSL_COMMON}

      void main() {
        vec3 p = position;
        float h = clamp(p.y, 0.0, 1.0);
        #ifdef USE_INSTANCING
          vec4 base = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 world = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vec3 instN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          vec4 base = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 world = modelMatrix * vec4(p, 1.0);
          vec3 instN = normalize(mat3(modelMatrix) * normal);
        #endif

        // Layered simplex-style wind waves travelling along uWindDir.
        float w1 = sin(dot(base.xz, uWindDir) * 0.11 + uTime * 1.8 + aBladeData.x * 6.2831);
        float w2 = sin(dot(base.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.27 - uTime * 2.6);
        float w3 = (kbsFbm(base.xz * 0.045 + uWindDir * uTime * 0.35) - 0.5) * 2.0;
        float wind = w1 * 0.55 + w2 * 0.25 + w3 * 0.65;
        float bend = h * h * (0.28 + uWindStrength * 0.85) * wind;
        world.xz += uWindDir * bend;

        // Real-time interactive trampling around Nader, companions & blasts.
        vec2 toPlayer = world.xz - uPlayerPos.xz;
        float pd = length(toPlayer);
        float tram = (1.0 - smoothstep(0.15, 2.25, pd)) * (0.35 + 0.65 * h);
        world.xz += normalize(toPlayer + vec2(0.0001, 0.0001)) * tram * 0.72;
        world.y -= tram * 0.42;

        vec2 toImpulse = world.xz - uImpulsePos.xz;
        float id = length(toImpulse);
        float imp = (1.0 - smoothstep(0.0, 7.0, id)) * uImpulseStrength;
        world.xz += normalize(toImpulse + vec2(0.0001, 0.0001)) * imp * 1.6 * h;
        world.y -= imp * 0.45 * h;

        vWorldPos = world.xyz;
        vNormal = normalize(instN + vec3(uWindDir * bend * 0.25, 0.0));
        vHeight = h;
        vTint = aBladeData.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vHeight;
      varying float vTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uGrassTint;
      ${GLSL_COMMON}
      ${GLSL_ECHO}

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float patch = kbsNoise2(vWorldPos.xz * 0.055);
        float patchFine = kbsNoise2(vWorldPos.xz * 0.23 + 17.3);
        // Shaded cool roots -> olive/emerald mid -> warm olive-gold sunlit tips.
        vec3 rootCol = uGrassTint * vec3(0.50, 0.56, 0.50);
        vec3 midCol = uGrassTint * vec3(1.06, 1.14, 0.90);
        vec3 tipCol = uGrassTint * mix(vec3(1.24, 1.26, 0.86), vec3(1.42, 1.24, 0.74), vTint);
        vec3 blade = mix(rootCol, midCol, smoothstep(0.0, 0.52, vHeight));
        blade = mix(blade, tipCol, smoothstep(0.45, 1.0, vHeight));
        blade *= mix(vec3(0.90, 0.97, 0.92), vec3(1.08, 1.05, 0.95), vTint);
        vec3 col = blade * mix(0.58, 1.18, vHeight) * mix(0.88, 1.12, patch) * mix(0.94, 1.06, patchFine);
        float wrap = clamp((dot(N, normalize(uSunDir)) + 0.45) / 1.45, 0.0, 1.0);
        col *= uAmbientColor * 0.62 + uSunColor * wrap * 1.08;
        // Warm translucent rim through twilight tips when backlit.
        float back = pow(max(dot(-V, normalize(uSunDir)), 0.0), 3.0) * vHeight * vHeight;
        col += uSunColor * tipCol * back * 0.45;
        col = kbsApplyEcho(col, vWorldPos, N, V, 0.22 + vHeight * 0.2);
        col = kbsApplyFog(col, vWorldPos, cameraPosition, uFogColor, uFogDensity);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function createCanopyMaterial(shared, tint = 0x35563b) {
  return new THREE.ShaderMaterial({
    name: 'KBS_InstancedCanopy',
    side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uCanopyTint: { value: new THREE.Color(tint) }
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      ${GLSL_COMMON}
      void main() {
        vec4 base = vec4(0.0);
        #ifdef USE_INSTANCING
          base = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 wn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #else
          base = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec3 wn = normalize(mat3(modelMatrix) * normal);
        #endif
        float sway = sin(uTime * 1.15 + base.x * 0.09 + base.z * 0.07) * (0.12 + uWindStrength * 0.35);
        world.xz += uWindDir * sway * clamp(position.y + 0.6, 0.0, 2.0);
        vWorldPos = world.xyz;
        vNormal = wn;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uCanopyTint;
      ${GLSL_COMMON}
      ${GLSL_ECHO}
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float upFactor = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
        float clump = kbsNoise2(vWorldPos.xz * 0.85 + vWorldPos.y * 0.55);
        float clump2 = kbsNoise2(vWorldPos.xz * 2.1 - vWorldPos.y * 1.3);
        // Shaded cool interior/underside, olive-emerald body, warm sunlit outer leaf.
        vec3 deepShade = uCanopyTint * vec3(0.44, 0.54, 0.48);
        vec3 midLeaf = uCanopyTint * vec3(1.08, 1.16, 0.94);
        vec3 sunTip = mix(uCanopyTint * 1.58, vec3(0.20, 0.30, 0.12), 0.28);
        vec3 leaf = mix(deepShade, midLeaf, smoothstep(0.05, 0.68, upFactor));
        leaf = mix(leaf, sunTip, smoothstep(0.58, 1.0, upFactor) * (0.40 + 0.60 * clump));
        leaf *= mix(0.80, 1.20, clump) * mix(0.92, 1.08, clump2);
        float wrap = clamp((dot(N, normalize(uSunDir)) + 0.5) / 1.5, 0.0, 1.0);
        float back = pow(max(dot(-V, normalize(uSunDir)), 0.0), 2.5);
        vec3 col = leaf * (uAmbientColor * (0.50 + upFactor * 0.34) + uSunColor * wrap * 1.16)
          + uSunColor * leaf * back * (0.24 + 0.22 * clump);
        col = kbsApplyEcho(col, vWorldPos, N, V, 0.2);
        col = kbsApplyFog(col, vWorldPos, cameraPosition, uFogColor, uFogDensity);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}
