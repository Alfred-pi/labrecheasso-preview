/* The story as numbers. Pure functions: given the scroll progress (0..1), the
   intro clock (0..1) and the pointer, return what the renderer needs. No DOM,
   no WebGL here, so the choreography can be read and tuned in one place.

   Units are metres. The wall stands at z = 0, the camera in front of it. */

export const TAN = 0.5;            // tan(vertical fov / 2), about 53 degrees
const PHOTO_DISTANCE = 30;         // the city, far behind the wall
const COVER_FROM = 0.6;            // camera distance from which the photo must fill the frame
const CAMERA_END = -1.22;          // where the camera stops, past the wall

/* When each text beat is on screen, as [start, end] of its fade in and out. */
export const BEATS = {
  hero: { in: [-1, -1], out: [0.06, 0.11] },
  context: { in: [0.12, 0.16], out: [0.23, 0.27] },
  think: { in: [0.29, 0.33], out: [0.42, 0.46] },
  act: { in: [0.47, 0.51], out: [0.6, 0.64] },
  promote: { in: [0.65, 0.69], out: [0.77, 0.81] },
  arrive: { in: [0.93, 0.975], out: [2, 2] },
};

/* Where the progress rail jumps to: a point where the beat is fully in. */
export const CHAPTERS = [
  { id: 'hero', at: 0 },
  { id: 'think', at: 0.375 },
  { id: 'act', at: 0.555 },
  { id: 'promote', at: 0.73 },
  { id: 'arrive', at: 1 },
];

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const span = (p, a, b) => clamp01((p - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
const mix = (a, b, t) => a + (b - a) * t;

const hexToLinear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2);

const PALETTE = {
  tint: hexToLinear('#b9b7b3'),
  ambient: [0.45, 0.46, 0.48],
  sunColor: [0.93, 0.92, 0.9],
  lampTone: [1.0, 0.96, 0.9],
  lampPower: 0.2,
  glow: 0.2,
  vignette: 0.22,
};

const SUN = (() => {
  const v = [-0.52, 0.6, 0.6];
  const length = Math.hypot(...v);
  return v.map((x) => x / length);
})();

/* Composition for a given canvas aspect ratio: how far the camera stands and
   where the breach sits. Landscape puts the breach right of the copy,
   portrait puts it below. */
export function layoutFor(aspect) {
  if (aspect < 1.05) {
    const viewWidth = 1.58;
    const distance = viewWidth / (2 * TAN * aspect);
    return { portrait: true, distance, breach: [0, -0.155 * 2 * TAN * distance], scale: 0.72 };
  }
  const distance = 2.4;
  const viewWidth = 2 * TAN * distance * aspect;
  return { portrait: false, distance, breach: [Math.min(0.2 * viewWidth, viewWidth / 2 - 0.9), -0.04], scale: 1 };
}

/* The three numbers that open the wall along the story, all measured on the
   collapse field of the fracture map (roughly: metres from the crack).
   crack: how far the main crack runs past the hole; plaster: the render that
   has fallen; brick: the bricks that have left. */
export function breachAt(p, intro, scale) {
  const plaster = scale * (0.1
    + 0.07 * smooth(span(p, 0.1, 0.27))
    + 0.21 * easeInOut(span(p, 0.27, 0.44))
    + 0.1 * smooth(span(p, 0.46, 0.62))
    + 0.1 * smooth(span(p, 0.64, 0.8))) * easeInOut(span(intro, 0.45, 0.9));
  const brick = scale * (0.055
    + 0.035 * smooth(span(p, 0.12, 0.3))
    + 0.2 * easeInOut(span(p, 0.45, 0.62))
    + 0.15 * easeInOut(span(p, 0.63, 0.8))
    + 0.07 * span(p, 0.8, 0.9)) * easeInOut(span(intro, 0.7, 1));
  const reach = (0.95 + 0.25 * smooth(span(p, 0.04, 0.3))) * smooth(span(intro, 0, 0.6));
  /* the fracture map ends 1.26 away along the crack: stay inside it */
  const crack = Math.min(reach, 1.2 - plaster);
  return { crack, plaster, brick };
}

export function sceneState({ progress: p, intro, aspect, pointer }) {
  const layout = layoutFor(aspect);
  const palette = PALETTE;
  const { crack, plaster, brick } = breachAt(p, intro, layout.scale);

  /* camera: a slow push during the chapters, then the dolly through the wall */
  const through = easeInOut(span(p, 0.81, 0.955));
  const align = smooth(span(p, 0.8, 0.92));
  const sway = 1 - smooth(span(p, 0.8, 0.9));
  const rest = layout.distance * (1 - 0.06 * smooth(span(p, 0, 0.81)));
  const z = mix(rest, -0.32, through) + (CAMERA_END + 0.32) * smooth(span(p, 0.9, 1));
  const cam = [
    mix(0, layout.breach[0], align) + pointer.x * 0.07 * sway,
    mix(0, layout.breach[1], align) + pointer.y * 0.05 * sway,
    z,
  ];

  /* the photograph: sized to cover the frame from the final camera position,
     gently framed on the Plainpalais buildings & ochre plaza through the breach */
  const reach = PHOTO_DISTANCE + COVER_FROM;
  const photoAspect = 1280 / 853;
  const halfHeight = TAN * reach * Math.max(1, aspect / photoAspect) * 1.01;
  const pan = 1 - smooth(span(p, 0.74, 0.88));
  const photo = [
    layout.breach[0] + (layout.portrait ? 0 : 1.2 * pan),
    layout.breach[1] + (layout.portrait ? -2.2 * pan : -0.6 * pan),
    halfHeight,
  ];

  /* the lamp follows the pointer across the wall; without a pointer it rests
     above the breach */
  const reachX = TAN * Math.max(z, 0.4) * aspect;
  const reachY = TAN * Math.max(z, 0.4);
  const lamp = pointer.active
    ? [cam[0] + pointer.x * reachX, cam[1] + pointer.y * reachY, 0.55]
    : [layout.breach[0] - 0.45, layout.breach[1] + 0.5, 0.6];

  const open = smooth(span(brick, 0.05, 0.4));
  return {
    cam,
    tan: TAN,
    breach: layout.breach,
    crack,
    crackTop: layout.portrait ? 1 : 0,
    plaster,
    brick,
    sun: SUN,
    sunColor: palette.sunColor,
    ambient: palette.ambient,
    lamp,
    lampColor: palette.lampTone.map((c) => c * palette.lampPower),
    tint: palette.tint,
    glow: palette.glow * (0.35 + 0.65 * open),
    photo,
    photoZ: PHOTO_DISTANCE,
    photoBlur: 1.5 * (1 - smooth(span(p, 0.4, 0.9))),
    wallBlur: 2.5 * smooth(span(p, 0.84, 0.93)),
    vignette: palette.vignette * (1 - through),
  };
}
