/* GLSL for the wall. One full-screen pass ray-casts a layered wall:

     z = 0            grey render, broken into shards around one long crack
     .. -RENDER_T     its thickness, marched so the broken edges show
     z = -RENDER_T    brick face, bricks removed one by one (brique-ids.png)
     .. -BRICK_T      the brick thickness, marched so the cut sides show
     z = -uPhotoZ     the city, a photograph far behind

   The fracture is drawn once, offline (tools/build_textures.py): a map of
   shards with the order in which they fall, and distance fields to their
   edges. The shader only compares those with three numbers that grow with the
   story: how far the crack has run, how much render is gone, how many bricks.

   The camera is a real perspective camera (uCam, metres). Moving it produces
   true parallax between the layers, which is what lets the page dolly through
   the breach. Textures are sampled with explicit LODs because most lookups sit
   inside branches. Lighting is computed in an approximate linear space. */

export const VERTEX = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAGMENT = `#version 300 es
precision highp float;

uniform vec2 uRes;
uniform vec3 uCam;
uniform float uTan;
uniform vec2 uBreach;
uniform float uCrack;     // how far the main crack reaches past the hole, metres
uniform float uCrackTop;  // 1 = nothing breaks above the breach (portrait: the copy sits there)
uniform float uPlaster;   // render shards below this value of the collapse field are gone
uniform float uBrick;     // same, for the bricks
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uLamp;
uniform vec3 uLampColor;
uniform vec3 uTint;
uniform float uGlow;
uniform vec4 uPhoto;      // centre.xy, half height, aspect
uniform float uPhotoZ;
uniform float uPhotoBlur; // extra LOD on the photograph (rack focus)
uniform float uWallBlur;  // extra LOD on the wall
uniform float uVignette;

uniform sampler2D tNoise;
uniform sampler2D tRender;
uniform sampler2D tRenderRelief;
uniform sampler2D tBrick;
uniform sampler2D tBrickRelief;
uniform sampler2D tBrickId;
uniform sampler2D tShard;   // R = when the shard falls, G = random, B = centre y
uniform sampler2D tEdge;    // R = distance to a shard edge, G = distance to the main crack
uniform sampler2D tField;   // the collapse field: which part of the wall goes first
uniform sampler2D tPhoto;

out vec4 outColor;

const float RENDER_TILE = 1.8;
const float BRICK_TILE = 1.5;
const float RENDER_T = 0.042;
const float BRICK_T = 0.24;
const int RENDER_STEPS = 4;
const int SIDE_STEPS = 8;

/* mirrored from tools/build_textures.py */
const float MAP_SIZE = 3.2;
const float FIELD_MAX = 1.6;
const float EDGE_MAX = 0.06;

const float MAIN_HALF = 0.015;   // half width of the main crack next to the hole
const float SIDE_HALF = 0.0042;  // half width of the cracks between shards
const float SIDE_REACH = 0.34;   // how far from the hole the shards come apart
const float OPEN = 1e-5;         // below this half width a crack counts as closed

float gNear;     // the wall falls into shadow as the camera passes through it
vec2 gRay;       // slope of the view ray, metres per metre of depth
float gPixel;    // size of one pixel on the wall plane, metres

vec2 at(float depth) { return uCam.xy + gRay * (uCam.z + depth); }

vec3 toLinear(vec3 c) { return c * c; }

float vnoise(vec2 x) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(tNoise, (i + f + 0.5) / 256.0, 0.0).r;
}

float fbm(vec2 x) {
  return vnoise(x) * 0.5 + vnoise(x * 2.03 + 17.1) * 0.25 + vnoise(x * 4.01 + 41.7) * 0.125;
}

/* ------------------------------------------------------------- the fracture */

vec2 mapUv(vec2 p) { return (p - uBreach) / MAP_SIZE + 0.5; }

float topFade(float y) { return uCrackTop * 1.3 * max(y - 0.25, 0.0); }

/* x = distance to the nearest shard edge, y = collapse field,
   z = distance to the main crack. Metres. */
float collapse(vec2 p) {
  return textureLod(tField, mapUv(p), 0.0).r * FIELD_MAX + topFade(p.y - uBreach.y);
}

vec3 fieldAt(vec2 p) {
  vec2 edge = textureLod(tEdge, mapUv(p), 0.0).rg * EDGE_MAX;
  return vec3(edge.x, collapse(p), edge.y);
}

vec3 shardAt(vec2 p) { return textureLod(tShard, mapUv(p), 0.0).rgb; }

bool shardGone(vec3 shard) {
  return shard.r * FIELD_MAX + topFade((shard.b - 0.5) * MAP_SIZE) < uPlaster;
}

/* Half widths of the open cracks where the collapse field has this value:
   x = the main crack, y = the cracks between shards. Both close with distance
   from the hole; the main one runs much further. */
vec2 gapHalf(float field) {
  float beyond = max(field - uPlaster, 0.0);
  float run = max(uCrack, 1e-3);
  /* max(): pow(0, y) is not exactly 0 on every GPU */
  return vec2(
    MAIN_HALF * min(1.0, run / 0.45) * (pow(max(clamp(1.0 - beyond / run, 0.0, 1.0), 1e-6), 0.65) - 1.3e-4),
    SIDE_HALF * smoothstep(0.1, 0.7, run) * pow(max(clamp(1.0 - beyond / SIDE_REACH, 0.0, 1.0), 1e-6), 1.5));
}

/* How far p is inside standing render, metres. Negative: no render there. */
float renderMargin(vec2 p) {
  if (shardGone(shardAt(p))) return -1.0;
  vec3 f = fieldAt(p);
  vec2 h = gapHalf(f.y);
  return min(h.x > OPEN ? f.z - h.x : 1.0, h.y > OPEN ? f.x - h.y : 1.0);
}

bool renderAt(vec2 p) { return renderMargin(p) > 0.0; }

/* 1 where a brick stands at wall point p. Half of the bricks leave whole
   (decided at their centre), the others are broken along the outline. */
float brickAt(vec2 p) {
  vec2 uv = p / BRICK_TILE;
  vec3 id = textureLod(tBrickId, uv, 0.0).rgb;
  vec2 f = fract(uv);
  vec2 c = id.rg + round(f - id.rg);
  vec2 centre = (floor(uv) + c) * BRICK_TILE;
  float jitter = (id.b - 0.5) * 0.07;
  float whole = collapse(centre) + jitter;
  float cut = collapse(p) + (vnoise(p * 34.0) - 0.5) * 0.035 + jitter * 0.4;
  float field = fract(id.b * 7.31) > 0.38 ? whole : min(cut, whole + 0.05);
  return step(uBrick, field);
}

/* ---------------------------------------------------------------- lighting */

vec3 lighting(vec3 P, vec3 N) {
  /* a slow falloff across the wall keeps large surfaces from looking flat */
  float sun = max(dot(N, uSun), 0.0) * (1.0 + 0.07 * clamp(dot(P.xy - uCam.xy, uSun.xy), -2.0, 2.0));
  vec3 L = uLamp - P;
  float d2 = dot(L, L);
  L *= inversesqrt(d2);
  float lamp = max(dot(N, L), 0.0) / (1.0 + d2 * 1.6);
  return uAmbient + uSunColor * sun + uLampColor * lamp;
}

float lodFor(float tile, float size, float depth) {
  float texels = 2.0 * uTan * max(uCam.z + depth, 1e-3) / uRes.y / tile * size;
  return max(log2(max(texels, 1e-4)), 0.0) + uWallBlur;
}

vec3 reliefNormal(vec3 relief, float strength) {
  vec2 n = (relief.rg * 2.0 - 1.0) * strength;
  return normalize(vec3(n, 1.0));
}

/* Light spilling out of the opening onto what surrounds it. */
vec3 spill(vec2 p) {
  float d = max(collapse(p) - uBrick, 0.0);
  return vec3(1.0, 0.86, 0.66) * uGlow * exp(-d * 5.5) * smoothstep(0.02, 0.2, uBrick);
}

/* The face of the render. margin: distance to the nearest open edge. */
vec3 shadeRender(vec2 p, vec3 f, vec3 shard, float margin, vec2 slope) {
  float lod = lodFor(RENDER_TILE, 2048.0, 0.0);
  vec2 uv = p / RENDER_TILE;
  /* a second, larger and offset layer of the same texture hides the repeat */
  vec2 uv2 = vec2(uv.y, -uv.x) * 0.83 + vec2(0.37, 0.13);
  float blend = smoothstep(0.3, 0.7, fbm(p * 0.9 + 7.0));
  vec3 albedo = mix(textureLod(tRender, uv, lod).rgb, textureLod(tRender, uv2, max(lod - 0.7, 0.0)).rgb, blend);
  albedo = toLinear(albedo) * 4.0 * uTint;
  vec3 relief = mix(textureLod(tRenderRelief, uv, max(lod - 1.0, 0.0)).rgb,
                    textureLod(tRenderRelief, uv2, max(lod - 1.7, 0.0)).rgb, blend);
  vec3 N = reliefNormal(relief, 0.72);

  /* weather: broad stains, darker where the hollows of the render hold dirt */
  float stain = fbm(p * vec2(1.7, 0.6) + 3.0);
  float streak = fbm(p * vec2(7.0, 0.55) + 19.0);
  albedo *= (0.82 + 0.36 * stain) * (0.93 + 0.14 * streak);
  albedo *= 0.86 + 0.14 * smoothstep(0.25, 0.6, relief.b);

  vec2 h = gapHalf(f.y);
  float loose = clamp(1.0 - (f.y - uPlaster) / 0.42, 0.0, 1.0) * smoothstep(0.1, 0.7, uCrack);

  /* shards that have come loose no longer sit quite flat */
  vec2 tilt = vec2(shard.g, fract(shard.g * 13.7)) - 0.5;
  N = normalize(N + vec3(tilt * 0.1 * loose, 0.0));
  albedo *= 1.0 + (fract(shard.g * 5.3) - 0.5) * 0.05 * loose;

  /* dirt gathered along the old crack */
  albedo *= 1.0 - 0.2 * exp(-f.z / 0.035) * step(1e-4, h.x);

  /* broken edge: a chamfer that tilts towards the gap and shows fresher cement */
  float chamfer = smoothstep(0.011, 0.0, margin) * step(margin, 0.5);
  N = normalize(N + vec3(-slope * chamfer * 2.4, 0.0));
  float grit = vnoise(p * 130.0);
  albedo = mix(albedo, uTint * (0.95 + grit * 0.35), chamfer * 0.5);

  vec3 col = albedo * lighting(vec3(p, 0.0), N);
  col += albedo * spill(p) * 0.5;
  return col;
}

/* The broken section of the render, seen from the side at this depth. */
vec3 shadeRenderEdge(vec2 p, float depth) {
  float e = 0.004;
  vec2 grad = vec2(fieldAt(p + vec2(e, 0.0)).x - fieldAt(p - vec2(e, 0.0)).x,
                   fieldAt(p + vec2(0.0, e)).x - fieldAt(p - vec2(0.0, e)).x);
  vec2 away = -grad / max(length(grad), 1e-5);
  vec3 N = normalize(vec3(away, 0.3));
  float deep = clamp(depth / RENDER_T, 0.0, 1.0);
  /* coarse aggregate in the section, a little lighter than the weathered face */
  float grit = vnoise(vec2(p.x + p.y, depth * 3.0) * 110.0);
  vec3 albedo = uTint * (0.78 + grit * 0.42) * mix(1.0, 0.86, deep);
  /* a narrow crack lets little light in: is there render just across? */
  float shut = renderAt(p + away * 0.016) ? 0.4 : 1.0;
  vec3 lit = lighting(vec3(p, -depth), N);
  vec3 col = albedo * (uAmbient * mix(1.0, 0.5, deep) + (lit - uAmbient) * mix(1.0, 0.45, deep)) * shut;
  return col + albedo * spill(p) * 0.4;
}

vec3 shadeBrickFace(vec2 p) {
  vec2 uv = p / BRICK_TILE;
  float lod = lodFor(BRICK_TILE, 1536.0, RENDER_T);
  vec3 albedo = toLinear(textureLod(tBrick, uv, lod).rgb) * 0.9;
  vec3 relief = textureLod(tBrickRelief, uv, max(lod - 1.0, 0.0)).rgb;
  vec3 N = reliefNormal(relief, 1.4);

  vec3 f = fieldAt(p);

  /* a veil of cement left on the bricks, denser near the render */
  float near = smoothstep(0.26, 0.0, uPlaster - f.y);
  float veil = smoothstep(0.4, 0.76, fbm(p * 5.0 + 5.0)) * (0.16 + near * 0.55);
  albedo = mix(albedo, uTint * 0.92, veil * (0.35 + relief.b * 0.3));

  /* shadow cast by the render, softened over three samples */
  vec2 toSun = uSun.xy / max(uSun.z, 0.2) * RENDER_T;
  float shade = 0.0;
  shade += float(renderAt(p + toSun * 0.45));
  shade += float(renderAt(p + toSun * 1.0));
  shade += float(renderAt(p + toSun * 1.7));
  float sunVisible = 1.0 - shade / 3.0;

  /* and how much sky the spot sees: three samples around it */
  float walls = float(renderAt(p + vec2(0.017, 0.004)))
              + float(renderAt(p + vec2(-0.012, 0.013)))
              + float(renderAt(p + vec2(-0.004, -0.017)));
  float sky = 1.0 - walls * 0.26;

  /* the crack goes on through the masonry */
  float through = gapHalf(f.y).x * 0.55;
  float fissure = through > 1e-4 ? smoothstep(through * 0.45, through, f.z) : 1.0;

  vec3 P = vec3(p, -RENDER_T);
  vec3 lit = lighting(P, N);
  vec3 unlit = uAmbient * sky + (lit - uAmbient) * (0.1 + 0.9 * sunVisible) * sky;
  vec3 col = albedo * unlit * (0.7 + 0.3 * relief.b) * mix(0.08, 1.0, fissure);
  col += albedo * spill(p);
  return col;
}

vec3 shadePhoto() {
  vec2 p = at(uPhotoZ);
  vec2 size = vec2(uPhoto.z * uPhoto.w, uPhoto.z) * 2.0;
  vec2 uv = clamp((p - uPhoto.xy) / size + 0.5, 0.0, 1.0);
  vec3 col = toLinear(textureLod(tPhoto, uv, uPhotoBlur).rgb);
  return col * 1.06 + vec3(0.012, 0.012, 0.016);
}

/* Everything behind the face of the render. */
vec3 shadeBehind() {
  /* the thickness of the render */
  if (uCam.z > 0.0) {
    float previous = 0.0;
    for (int i = 1; i <= RENDER_STEPS; i++) {
      float depth = RENDER_T * float(i) / float(RENDER_STEPS);
      if (renderAt(at(depth))) {
        float lo = previous;
        float hi = depth;
        for (int k = 0; k < 2; k++) {
          float mid = 0.5 * (lo + hi);
          if (renderAt(at(mid))) hi = mid; else lo = mid;
        }
        return shadeRenderEdge(at(hi), hi) * gNear;
      }
      previous = depth;
    }
  }

  if (uCam.z + RENDER_T > 0.0) {
    vec2 p1 = at(RENDER_T);
    if (brickAt(p1) > 0.5) return shadeBrickFace(p1) * gNear;
  }

  /* march through the thickness of the bricks */
  float previous = RENDER_T;
  for (int i = 1; i <= SIDE_STEPS; i++) {
    float depth = RENDER_T + BRICK_T * float(i) / float(SIDE_STEPS);
    if (uCam.z + depth <= 0.0) { previous = depth; continue; }
    if (brickAt(at(depth)) > 0.5) {
      float lo = max(previous, -uCam.z + 1e-3);
      float hi = depth;
      for (int k = 0; k < 4; k++) {
        float mid = 0.5 * (lo + hi);
        if (brickAt(at(mid)) > 0.5) hi = mid; else lo = mid;
      }
      vec2 ph = at(hi);
      float deep = clamp((hi - RENDER_T) / BRICK_T, 0.0, 1.0);
      /* which face did the ray enter through? Undo the vertical part of the
         last few millimetres: still inside means a vertical face. */
      vec2 back = ph - normalize(gRay + 1e-6) * 0.007;
      bool vertical = brickAt(vec2(ph.x, back.y)) < 0.5 ? false : brickAt(vec2(back.x, ph.y)) < 0.5;
      vec2 suv;
      vec3 N;
      if (vertical) {
        suv = vec2(hi * 1.6, ph.y);
        N = vec3(-sign(gRay.x), 0.0, 0.12);
      } else {
        suv = vec2(ph.x, hi * 1.6);
        N = vec3(0.0, -sign(gRay.y), 0.12);
      }
      float lod = lodFor(BRICK_TILE, 1536.0, hi) + 0.5;
      vec3 face = toLinear(textureLod(tBrick, suv / BRICK_TILE, lod).rgb) * 0.82;
      float bed = textureLod(tBrickRelief, suv / BRICK_TILE, lod).b;
      vec3 albedo = face * (0.6 + 0.4 * bed);
      vec3 lit = lighting(vec3(ph, -hi), normalize(N));
      float sunReach = mix(0.9, 0.08, smoothstep(0.0, 0.7, deep));
      float occlusion = mix(0.95, 0.3, deep);
      return (albedo * (uAmbient * occlusion + (lit - uAmbient) * sunReach)
           + albedo * vec3(1.0, 0.86, 0.66) * uGlow * 0.35 * deep) * gNear;
    }
    previous = depth;
  }

  return shadePhoto();
}

void main() {
  vec2 ndc = (gl_FragCoord.xy / uRes * 2.0 - 1.0) * vec2(uRes.x / uRes.y, 1.0);
  gRay = ndc * uTan;
  gPixel = 2.0 * uTan * max(uCam.z, 1e-3) / uRes.y;
  gNear = mix(0.2, 1.0, smoothstep(0.1, 0.8, uCam.z));

  vec2 p0 = at(0.0);
  vec3 f = fieldAt(p0);
  vec3 shard = shardAt(p0);
  vec2 slope = vec2(dFdx(f.x), dFdy(f.x));
  slope /= max(length(slope), 1e-6);

  /* coverage of the render: none where the shard fell, and none inside an
     open crack. A crack thinner than a pixel only darkens it in proportion. */
  float aa = gPixel * 0.75;
  float cover = 0.0;
  float margin = -1.0;
  if (uCam.z > 0.0 && !shardGone(shard)) {
    vec2 h = gapHalf(f.y);
    float mainGap = (1.0 - smoothstep(-aa, aa, f.z - h.x)) * clamp(h.x / aa, 0.0, 1.0);
    float sideGap = (1.0 - smoothstep(-aa, aa, f.x - h.y)) * clamp(h.y / aa, 0.0, 1.0);
    cover = 1.0 - max(mainGap, sideGap);
    margin = min(h.x > OPEN ? f.z - h.x : 1.0, h.y > OPEN ? f.x - h.y : 1.0);
  }

  vec3 col = vec3(0.0);
  if (cover < 1.0) col = shadeBehind();
  if (cover > 0.0) col = mix(col, shadeRender(p0, f, shard, margin, slope) * gNear, cover);

  col *= 1.0 - uVignette * dot(ndc, ndc) / (1.0 + (uRes.x / uRes.y) * (uRes.x / uRes.y));
  col = sqrt(max(col, 0.0));
  col += (textureLod(tNoise, gl_FragCoord.xy / 256.0, 0.0).b - 0.5) / 255.0;
  outColor = vec4(col, 1.0);
}
`;
