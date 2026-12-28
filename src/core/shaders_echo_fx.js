// ============================================================================
// src/core/shaders_echo_fx.js — Signature Memory-Echo Vision & HDR Post FX
// Expanding cyan-gold spherical wave (بصيرة الأثر), holographic Echo-Bridges,
// volumetric Fresnel light cones, ACES filmic + 4 procedural LUT moods.
// ============================================================================

import * as THREE from 'three';

export const LUT_MOODS = Object.freeze([
  Object.freeze({ id: 'twilight', localeKey: 'lut_twilight' }),
  Object.freeze({ id: 'golden', localeKey: 'lut_golden' }),
  Object.freeze({ id: 'noir', localeKey: 'lut_noir' }),
  Object.freeze({ id: 'ornoor', localeKey: 'lut_ornoor' })
]);

const FULLSCREEN_VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// ---------------------------------------------------------------------------
// 1. Memory-Echo Vision (بصيرة الأثر) full-screen depth-aware world pass
// ---------------------------------------------------------------------------
export function createEchoVisionShader() {
  return {
    name: 'KBS_EchoVisionPass',
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uInvProjection: { value: new THREE.Matrix4() },
      uCameraWorld: { value: new THREE.Matrix4() },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 },
      uEchoOrigin: { value: new THREE.Vector3() },
      uEchoRadius: { value: 0 },
      uEchoStrength: { value: 0 },
      uEchoPulse: { value: 0 },
      uChromaticPulse: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      uniform sampler2D tDepth;
      uniform mat4 uInvProjection;
      uniform mat4 uCameraWorld;
      uniform vec2 uResolution;
      uniform float uTime;
      uniform vec3 uEchoOrigin;
      uniform float uEchoRadius;
      uniform float uEchoStrength;
      uniform float uEchoPulse;
      uniform float uChromaticPulse;

      vec3 worldFromDepth(vec2 uv, float depth) {
        vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
        vec4 view = uInvProjection * clip;
        view /= view.w;
        return (uCameraWorld * view).xyz;
      }

      void main() {
        vec2 uv = vUv;
        vec2 centered = uv - 0.5;
        float radial = length(centered);
        // Radial chromatic pulse on Echo activation and Resonance Parry flash.
        vec2 chroma = centered * uChromaticPulse * 0.014 * (0.35 + radial);
        vec3 color;
        color.r = texture2D(tDiffuse, clamp(uv + chroma, 0.0, 1.0)).r;
        color.g = texture2D(tDiffuse, uv).g;
        color.b = texture2D(tDiffuse, clamp(uv - chroma, 0.0, 1.0)).b;

        if (uEchoStrength > 0.001 || uEchoPulse > 0.001) {
          float depth = texture2D(tDepth, uv).x;
          if (depth < 0.9999) {
            vec3 wp = worldFromDepth(uv, depth);
            vec2 texel = 1.5 / uResolution;
            vec2 uvX = clamp(uv + vec2(texel.x, 0.0), 0.0, 1.0);
            vec2 uvY = clamp(uv + vec2(0.0, texel.y), 0.0, 1.0);
            float dx = texture2D(tDepth, uvX).x;
            float dy = texture2D(tDepth, uvY).x;
            vec3 px = worldFromDepth(uvX, dx);
            vec3 py = worldFromDepth(uvY, dy);
            vec3 N = normalize(cross(px - wp, py - wp));
            vec3 camPos = uCameraWorld[3].xyz;
            vec3 V = normalize(camPos - wp);
            if (dot(N, V) < 0.0) N = -N;

            float dist = distance(wp, uEchoOrigin);
            float inside = 1.0 - smoothstep(uEchoRadius - 5.0, uEchoRadius + 1.5, dist);
            float echoActive = uEchoStrength * inside;
            float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
            vec3 indigo = mix(vec3(0.022, 0.030, 0.092), vec3(0.14, 0.20, 0.36), clamp(lum * 1.5, 0.0, 1.0));
            color = mix(color, indigo, echoActive * 0.62);

            // Fresnel edge-glow + animated vertical scan-shimmer on ancient matter.
            float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
            float scan = 0.5 + 0.5 * sin(wp.y * 4.1 - uTime * 6.0 + wp.x * 0.24);
            vec3 echoTint = mix(vec3(0.28, 0.88, 1.0), vec3(1.0, 0.78, 0.34), scan);
            float shimmer = smoothstep(0.65, 1.0, scan) * 0.35;
            color += echoTint * echoActive * (fres * 1.35 + shimmer * 0.4);

            // Crisp expanding cyan-gold spherical resonance shell.
            float shell = exp(-pow((dist - uEchoRadius) / 2.8, 2.0)) * uEchoPulse;
            float band = exp(-pow((dist - uEchoRadius) / 0.55, 2.0)) * uEchoPulse * 1.4;
            color += mix(vec3(0.32, 0.92, 1.0), vec3(1.0, 0.76, 0.32), fres) * (shell * 1.1 + band);
          }
        }
        gl_FragColor = vec4(color, 1.0);
      }
    `
  };
}

// Bind shared engine uniforms by reference (ShaderPass clones uniforms internally).
export function bindEchoPass(pass, shared, extras = {}) {
  pass.uniforms.uTime = shared.uTime;
  pass.uniforms.uEchoOrigin = shared.uEchoOrigin;
  pass.uniforms.uEchoRadius = shared.uEchoRadius;
  pass.uniforms.uEchoStrength = shared.uEchoStrength;
  pass.uniforms.uEchoPulse = shared.uEchoPulse;
  pass.uniforms.uChromaticPulse = extras.uChromaticPulse || { value: 0 };
  return pass;
}

// ---------------------------------------------------------------------------
// 2. Holographic Echo-Bridge & Memory Silhouette Shader
// ---------------------------------------------------------------------------
export function createEchoBridgeMaterial(shared, options = {}) {
  return new THREE.ShaderMaterial({
    name: 'KBS_HolographicMemory',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: shared.uTime,
      uFogColor: shared.uFogColor,
      uFogDensity: shared.uFogDensity,
      uSolidify: { value: options.solidify !== undefined ? options.solidify : 1.0 },
      uAlpha: { value: options.alpha !== undefined ? options.alpha : 0.78 },
      uBridgeColor: { value: new THREE.Color(options.color || 0x7fe6ff) },
      uGoldColor: { value: new THREE.Color(0xf2d79f) }
    },
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uSolidify;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        // Animated vertex ripple while solidifying or fading out.
        float ripple = sin(p.x * 1.8 + p.z * 1.4 + uTime * 5.2) * 0.075 * (1.0 - uSolidify * 0.55);
        p.y += ripple;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSolidify;
      uniform float uAlpha;
      uniform vec3 uBridgeColor;
      uniform vec3 uGoldColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;

      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float scan = 0.5 + 0.5 * sin(vWorldPos.y * 6.5 - uTime * 4.8);
        float dissolve = h21(floor(vWorldPos.xz * 2.4 + vWorldPos.y * 1.3));
        float edge = smoothstep(0.0, 0.08, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
        float sparks = pow(h21(floor(vec2(vWorldPos.x * 3.0 + uTime * 0.5, vWorldPos.y * 5.0 - uTime * 2.0))), 18.0);

        vec3 col = mix(uBridgeColor, uGoldColor, scan * 0.55 + fres * 0.35);
        col *= 0.55 + fres * 1.9 + sparks * 2.5;
        float alpha = uAlpha * uSolidify * (0.32 + fres * 0.72 + scan * 0.18) * edge;
        alpha *= smoothstep(0.03, 0.18, dissolve + uSolidify * 0.5);
        float fog = 1.0 - exp(-uFogDensity * uFogDensity * distance(vWorldPos, cameraPosition) * distance(vWorldPos, cameraPosition));
        col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 3. Volumetric Fresnel Light Cones & Beams
// ---------------------------------------------------------------------------
export function createVolumetricConeMaterial(options = {}) {
  return new THREE.ShaderMaterial({
    name: 'KBS_VolumetricFresnelCone',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(options.color || 0xffc978) },
      uIntensity: { value: options.intensity !== undefined ? options.intensity : 1.0 },
      uFadeRange: { value: options.fadeRange || 60.0 },
      uFogDensity: options.fogDensity || { value: 0.00135 },
      uSeed: { value: options.seed || 0 }
    },
    vertexShader: /* glsl */`
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uFadeRange;
      uniform float uFogDensity;
      uniform float uSeed;

      float h21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float fres = pow(1.0 - abs(dot(N, V)), 1.6);
        float along = clamp(vUv.y, 0.0, 1.0);
        float vertical = smoothstep(0.0, 0.14, along) * (1.0 - smoothstep(0.65, 1.0, along));
        float dust = 0.72 + 0.28 * sin(along * 22.0 - uTime * 1.4 + uSeed + h21(vUv * 6.0) * 6.28);
        float dist = distance(vWorldPos, cameraPosition);
        float distFade = exp(-dist / uFadeRange) * (1.0 - exp(-uFogDensity * dist * 0.15));
        float alpha = uIntensity * (0.10 + fres * 0.72) * vertical * dust * clamp(distFade * 2.6, 0.12, 1.0);
        gl_FragColor = vec4(uColor * (0.8 + fres * 1.6) * uIntensity, clamp(alpha, 0.0, 0.65));
      }
    `
  });
}

// ---------------------------------------------------------------------------
// 4. ACES Filmic + 4 Procedural LUT Moods + Grain + Vignette Final Pass
// ---------------------------------------------------------------------------
export function createFilmicLUTShader() {
  return {
    name: 'KBS_ACESFilmicLUTPass',
    uniforms: {
      tDiffuse: { value: null },
      uExposure: { value: 1.05 },
      uLutMood: { value: 0 },
      uTime: { value: 0 },
      uGrain: { value: 0.032 },
      uVignette: { value: 0.34 },
      uChromaticPulse: { value: 0 },
      uResolution: { value: new THREE.Vector2(1280, 720) }
    },
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D tDiffuse;
      uniform float uExposure;
      uniform int uLutMood;
      uniform float uTime;
      uniform float uGrain;
      uniform float uVignette;
      uniform float uChromaticPulse;
      uniform vec2 uResolution;

      vec3 acesFilmic(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      vec3 applyLutMood(vec3 c, int mood) {
        float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
        if (mood == 0) {
          // شفق الظلال / Twilight Mystique: indigo shadows, warm-antique highs.
          vec3 shadows = vec3(0.80, 0.90, 1.16);
          vec3 highs = vec3(1.12, 1.02, 0.92);
          c *= mix(shadows, highs, smoothstep(0.08, 0.85, lum));
          c = mix(vec3(lum), c, 1.08);
        } else if (mood == 1) {
          // غسق ذهبي / Golden Dusk: amber lift, gentle contrast.
          c *= vec3(1.17, 1.04, 0.84);
          c = pow(max(c, 0.0), vec3(0.96)) * 1.04;
        } else if (mood == 2) {
          // ليل نوار / Deep Shadow Noir: crushed blacks, desaturated steel.
          c = mix(vec3(lum), c, 0.42);
          c = (c - 0.045) * 1.22;
          c *= vec3(0.92, 0.96, 1.06);
        } else {
          // نور أور-نور / Ethereal Blue: luminous cyan-blue highlights.
          c *= mix(vec3(0.78, 0.92, 1.20), vec3(0.96, 1.14, 1.18), smoothstep(0.1, 0.9, lum));
          c += vec3(0.005, 0.018, 0.030);
        }
        return max(c, 0.0);
      }

      vec3 linearToSRGB(vec3 c) {
        vec3 lo = c * 12.92;
        vec3 hi = 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055;
        return mix(lo, hi, step(vec3(0.0031308), c));
      }

      void main() {
        vec2 uv = vUv;
        vec2 centered = uv - 0.5;
        float r = length(centered);
        vec2 shift = centered * uChromaticPulse * 0.018 * (0.4 + r);
        vec3 hdr;
        hdr.r = texture2D(tDiffuse, clamp(uv + shift, 0.0, 1.0)).r;
        hdr.g = texture2D(tDiffuse, uv).g;
        hdr.b = texture2D(tDiffuse, clamp(uv - shift, 0.0, 1.0)).b;

        hdr *= uExposure;
        hdr = applyLutMood(hdr, uLutMood);
        vec3 mapped = acesFilmic(hdr);

        // Cinematic vignette.
        float vig = 1.0 - uVignette * smoothstep(0.24, 0.82, r);
        mapped *= vig;

        // Subtle animated film grain, dithered in display space.
        float grain = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 137.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        mapped += grain * uGrain;

        gl_FragColor = vec4(linearToSRGB(clamp(mapped, 0.0, 1.0)), 1.0);
      }
    `
  };
}
