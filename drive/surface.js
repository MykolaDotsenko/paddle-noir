import { LAMPLIGHT, ROOMLIGHT } from './night-surface.js';

/**
 * The shaders of stage 2, as pieces of GLSL put into three's own physical material. That one keeps
 * doing the light, the shadows and the haze; what is said here is what a thing is made of at each
 * point: its color, how rough it is, and which way it faces.
 *
 * Every pattern is laid by the meter in the street's own coordinates, and on a car in those of its
 * body, so it stays put as things move. The street's repeat every 800 meters, as its blocks do.
 * What is between `#ifdef NIGHT` and its end is of stage 4.
 *
 * @import { IUniform, Material, WebGLProgramParametersWithUniforms } from 'three'
 */

const PLACE_VERTEX = /* glsl */ `
varying vec3 vPlace;
varying vec3 vFace;
varying vec3 vWorld;
flat varying vec3 vSize;
flat varying vec3 vMiddle;
#ifdef BODY
  attribute vec3 bodyAt;
  attribute vec3 bodySize;
  attribute float bodySeed;
  flat varying float vSeed;
#endif
uniform float along;
`;

const PLACE = /* glsl */ `
#ifdef BODY
  vPlace = transformed * bodySize + bodyAt;
  vSize = bodySize;
  vMiddle = bodyAt;
  vFace = normal;
  vSeed = bodySeed;
  vWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vec4 placed = instanceMatrix * vec4(transformed, 1.0);
  vWorld = (modelMatrix * placed).xyz;
  vPlace = placed.xyz - vec3(0.0, 0.0, along);
  vMiddle = instanceMatrix[3].xyz - vec3(0.0, 0.0, along);
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vFace = normalize(mat3(instanceMatrix) * (normal / (vSize * vSize)));
#endif
`;

const COMMON = /* glsl */ `
varying vec3 vPlace;
varying vec3 vFace;
varying vec3 vWorld;
flat varying vec3 vSize;
flat varying vec3 vMiddle;
#ifdef BODY
  flat varying float vSeed;
#endif
uniform sampler2D noise;
uniform sampler2D marks;

/** What the surface is like here: filled in by each material, read by three's shader below. */
vec3 madeColor;
float madeRough;
float madeGloss;
vec3 madeNormal;
vec3 madeGlow;

float lumOf(vec3 color) { return dot(color, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** The ring closes after 800 meters, so what a place draws by lot is the same after them too. */
float ring(float z) { return mod(z, 800.0); }

/** The two directions that lie in a flat facing along one of the axes. */
void lay(vec3 face, out vec3 u, out vec3 v) {
  vec3 way = abs(face);
  if (way.y > way.x && way.y > way.z) { u = vec3(1.0, 0.0, 0.0); v = vec3(0.0, 0.0, -1.0); }
  else if (way.x > way.z) { u = vec3(0.0, 0.0, face.x > 0.0 ? -1.0 : 1.0); v = vec3(0.0, 1.0, 0.0); }
  else { u = vec3(face.z > 0.0 ? 1.0 : -1.0, 0.0, 0.0); v = vec3(0.0, 1.0, 0.0); }
}
vec3 bumped(sampler2D relief, vec2 uv, float strength, vec3 face, vec3 u, vec3 v) {
  vec3 bump = texture2D(relief, uv).xyz * 2.0 - 1.0;
  return normalize(face * max(bump.z, 0.05) + (u * bump.x + v * bump.y) * strength);
}
${LAMPLIGHT}`;

const AFTER = {
  '#include <color_fragment>': /* glsl */ `
    madeColor = vec3(1.0); madeRough = 0.8; madeGloss = 1.0; madeNormal = normalize(vFace); madeGlow = vec3(0.0);
    make(vColor.rgb);
    diffuseColor.rgb = madeColor;`,
  '#include <roughnessmap_fragment>': 'float roughnessFactor = madeRough;',
  '#include <normal_fragment_maps>': /* glsl */ `
    #ifdef BODY
      // The body leans with the car: from its own directions to the eye's by the slope of the surface.
      normal = normalize(normal + (bodyToView(madeNormal) - bodyToView(normalize(vFace))));
    #else
      normal = normalize(mat3(viewMatrix) * madeNormal);
    #endif`,
  '#include <emissivemap_fragment>': /* glsl */ `totalEmissiveRadiance += madeGlow;
    #ifdef NIGHT
      totalEmissiveRadiance += diffuseColor.rgb * lamplight(vWorld, inverseTransformDirection(normal, viewMatrix));
    #endif`,
  '#include <lights_fragment_maps>': /* glsl */ `#include <lights_fragment_maps>
    #ifdef WET
      // What a wet road mirrors is in its glow already.
      radiance = vec3(0.0);
    #endif
    #ifdef MIRRORS
      radiance = streetFrom(vWorld, inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), material.roughness, radiance);
      #ifdef USE_CLEARCOAT
        clearcoatRadiance = streetFrom(vWorld, inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix), material.clearcoatRoughness, clearcoatRadiance);
      #endif
    #endif`,
  '#include <lights_fragment_end>': /* glsl */ `#include <lights_fragment_end>
    #if defined(WET) && defined(NIGHT)
      // A puddle shows the lamp itself, so it needs no glint of one besides.
      reflectedLight.directSpecular *= madeGloss;
    #endif`,
  '#include <lights_physical_fragment>': /* glsl */ `#include <lights_physical_fragment>
    #ifdef USE_CLEARCOAT
      material.clearcoat *= madeGloss;
    #endif`,
};

/** A car turns no more than a few degrees, so its own directions do for the street's. */
const BODY_TO_VIEW = 'vec3 bodyToView(vec3 way) { return mat3(viewMatrix) * way; }\n';

/**
 * @template {Material} T
 * @param {T} material one of three's physical ones
 * @param {string} name of what it is made of, told apart from the others by it
 * @param {string} make GLSL with a `void make(vec3 paint)` that fills in the surface
 * @param {Record<string, IUniform>} uniforms
 * @param {Record<string, string>} [defines] `BODY` on a car, `WET` where the glow holds what it mirrors, `MIRRORS` with a `streetFrom`, `NIGHT` when the lamps are on
 * @returns {T}
 */
export function dress(material, name, make, uniforms, defines = {}) {
  material.defines = { ...material.defines, ...defines };
  material.customProgramCacheKey = () => `street ${name}`;
  material.onBeforeCompile = (/** @type {WebGLProgramParametersWithUniforms} */ shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${PLACE_VERTEX}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`);
    shader.fragmentShader = Object.entries(AFTER)
      .reduce((code, [at, piece]) => code.replace(at, piece), shader.fragmentShader)
      .replace('void main() {', `${COMMON}${'BODY' in defines ? BODY_TO_VIEW : ''}${make}\nvoid main() {`);
  };
  return material;
}

/** Photos on a flat. Asks for `photoColor`, `photoRelief`, `photoRough`, `photoMean` and `photoAcross`. */
const PHOTO = /* glsl */ `
uniform sampler2D photoColor;
uniform sampler2D photoRelief;
uniform sampler2D photoRough;
uniform vec3 photoMean;
uniform float photoAcross;
/** How the photo differs from its own average, so that a house keeps the color it was painted. */
vec3 toneOf(vec3 photo, float hue) { return mix(vec3(lumOf(photo) / lumOf(photoMean)), photo / photoMean, hue); }
`;

/** Rain has run down a wall, and the street has splashed its foot. */
const GRIME = /* glsl */ `
float grimeOf(vec2 wall, float high) {
  float runs = texture2D(noise, vec2(wall.x / 6.25, wall.y / 80.0)).b;
  float blots = texture2D(noise, wall / 25.0).r;
  float foot = exp(-high * 1.1);
  return clamp(smoothstep(0.45, 0.95, runs) * 0.45 + smoothstep(0.5, 0.9, blots) * 0.35 + foot * (0.35 + blots * 0.5), 0.0, 1.0);
}
`;

export const BRICK = /* glsl */ `${PHOTO}${GRIME}
void make(vec3 paint) {
  vec3 u; vec3 v;
  lay(vFace, u, v);
  vec2 wall = vec2(dot(vPlace, u), dot(vPlace, v));
  vec2 uv = wall / photoAcross;
  vec3 photo = texture2D(photoColor, uv).rgb;
  // Mortar is what has no red to it.
  float mortar = 1.0 - smoothstep(0.32, 0.55, (photo.r - photo.b) / max(photo.r, 0.02));
  vec3 brick = paint * toneOf(photo, 0.45);
  madeColor = mix(brick, vec3(0.42, 0.39, 0.35) * (lumOf(photo) / lumOf(photoMean)) * 0.8, mortar * 0.75);
  float grime = grimeOf(wall, vPlace.y);
  madeColor *= mix(vec3(1.0), vec3(0.42, 0.4, 0.39), grime * 0.75) * (0.85 + 0.3 * texture2D(noise, wall / 50.0).g);
  if (vFace.y > 0.5) { madeColor = vec3(0.11, 0.11, 0.115) * (0.7 + 0.6 * texture2D(noise, wall / 12.5).g); }
  madeRough = clamp(texture2D(photoRough, uv).g * 1.08, 0.3, 1.0);
  madeNormal = bumped(photoRelief, uv, 1.15, vFace, u, v);
}`;

/** Render, panels and stone, by how strongly the concrete shows through the paint. */
export const CONCRETE = /* glsl */ `${PHOTO}${GRIME}
uniform float bare;
uniform float dirty;
void make(vec3 paint) {
  vec3 u; vec3 v;
  lay(vFace, u, v);
  vec2 wall = vec2(dot(vPlace, u), dot(vPlace, v));
  vec2 uv = wall / photoAcross;
  vec3 tone = toneOf(texture2D(photoColor, uv).rgb, 0.4);
  // Again and larger, so that no eye finds where it repeats.
  tone *= mix(vec3(1.0), toneOf(texture2D(photoColor, uv.yx / 4.0 + 0.37).rgb, 0.0), 0.6);
  madeColor = paint * mix(vec3(1.0), tone, bare);
  float grime = grimeOf(wall, vPlace.y) * dirty;
  madeColor *= mix(vec3(1.0), vec3(0.45, 0.42, 0.38), grime);
  if (vFace.y > 0.5) { madeColor = mix(madeColor, vec3(0.16, 0.155, 0.15), 0.55) * (0.75 + 0.5 * texture2D(noise, wall / 12.5).g); }
  madeRough = clamp(mix(0.72, texture2D(photoRough, uv).g * 1.1, bare) + grime * 0.15, 0.3, 1.0);
  madeNormal = bumped(photoRelief, uv, 0.5 + bare, vFace, u, v);
}`;

/** The road, and on it the paint: where the paint has gone the same road shows. */
const TARMAC = /* glsl */ `${PHOTO}
uniform float lane;
struct Tarmac { vec3 color; float rough; vec3 normal; float crack; float track; };

float nearBox(vec2 p, vec2 size) { vec2 q = abs(p) - size; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }

Tarmac tarmac(vec3 face, vec3 paint) {
  Tarmac made;
  vec2 p = vec2(vPlace.x, -vPlace.z);
  vec3 u = vec3(1.0, 0.0, 0.0);
  vec3 v = vec3(0.0, 0.0, -1.0);
  vec2 uv = p / photoAcross;
  vec4 blots = texture2D(noise, p / 50.0);
  vec4 fine = texture2D(noise, p / 6.25);

  // Two cuts of the photo, one for the other by the blotches.
  float cut = smoothstep(0.42, 0.58, blots.g);
  vec2 other = uv + vec2(0.43, 0.27);
  vec3 photo = mix(texture2D(photoColor, uv).rgb, texture2D(photoColor, other).rgb, cut);
  vec3 bump = mix(texture2D(photoRelief, uv).xyz, texture2D(photoRelief, other).xyz, cut) * 2.0 - 1.0;
  made.color = paint * toneOf(photo, 0.5) * (0.78 + 0.44 * blots.r);
  made.rough = mix(texture2D(photoRough, uv).g, texture2D(photoRough, other).g, cut) * 0.98;
  float strength = 1.3;

  // Wheels polish two tracks in every lane, and between them it drips.
  float inLane = abs(fract(p.x / lane + 0.5) - 0.5) * lane;
  float onRoad = 1.0 - smoothstep(5.3, 5.9, abs(p.x));
  made.track = exp(-pow((inLane - 0.8) / 0.3, 2.0)) * onRoad;
  made.color *= 1.0 - 0.16 * made.track;
  made.rough -= 0.13 * made.track;
  float drip = exp(-pow(inLane / 0.32, 2.0)) * onRoad * smoothstep(0.45, 0.85, fine.r * 0.6 + blots.b * 0.5);
  made.color *= 1.0 - 0.38 * drip;
  made.rough -= 0.12 * drip;

  // Patches: here and there a square was cut out and filled anew.
  vec2 cell = vec2(floor((p.x + 5.1) / lane), floor(p.y / 12.5));
  vec2 lot = vec2(cell.x, ring(cell.y * 12.5) / 12.5);
  float patched = 0.0;
  if (hash(lot + 3.7) < 0.4 && onRoad > 0.5) {
    vec2 half_ = vec2(mix(0.45, 1.35, hash(lot + 11.3)), mix(0.7, 3.6, hash(lot + 5.9)));
    vec2 middle = vec2((cell.x + 0.5) * lane - 5.1 + (hash(lot + 1.1) - 0.5) * (lane - 2.0 * half_.x) * 0.8, (cell.y + 0.5 + (hash(lot + 8.2) - 0.5) * 0.35) * 12.5);
    float off = nearBox(p - middle, half_) + (fine.g - 0.5) * 0.09;
    float soft = fwidth(off) + 0.01;
    patched = 1.0 - smoothstep(-soft, soft, off);
    vec3 fill = paint * toneOf(texture2D(photoColor, uv * 1.0 + 0.61).rgb, 0.4) * mix(0.5, 0.82, hash(lot + 2.3));
    made.color = mix(made.color, fill * (0.9 + 0.2 * fine.b), patched);
    // Sealed along its edge with tar.
    float seam = 1.0 - smoothstep(0.02, 0.05 + soft, abs(off + 0.02));
    made.color = mix(made.color, vec3(0.018), seam * 0.85);
    made.rough = mix(made.rough, 0.5, seam * 0.8);
  }

  // Cracks: all over where the road is worn out, few elsewhere.
  float worn = smoothstep(0.4, 0.75, blots.b + blots.a * 0.25);
  float crack = max(texture2D(marks, p / 12.5).r * (0.25 + 0.75 * worn), texture2D(marks, p.yx / 5.0 + 0.3).r * smoothstep(0.62, 0.8, blots.b) * 0.8);
  made.crack = smoothstep(0.12, 0.5, crack) * (1.0 - patched * 0.9);
  made.color *= 1.0 - 0.8 * made.crack;
  made.rough = mix(made.rough, 1.0, made.crack);

  // A manhole now and then.
  vec2 hole = vec2(floor(p.y / 40.0), 7.0);
  hole.x = ring(hole.x * 40.0) / 40.0;
  vec2 from = p - vec2((floor(hash(hole) * 3.0) - 1.0) * lane + 0.2, (floor(p.y / 40.0) + 0.25 + hash(hole + 4.0) * 0.5) * 40.0);
  float round_ = length(from);
  if (round_ < 0.5) {
    float edge = fwidth(round_) + 0.004;
    float lid = 1.0 - smoothstep(0.33 - edge, 0.33 + edge, round_);
    float rim = 1.0 - smoothstep(0.42 - edge, 0.42 + edge, round_);
    vec2 studs = abs(fract(from * 14.0) - 0.5);
    float stud = smoothstep(0.32, 0.2, max(studs.x, studs.y)) * step(round_, 0.3);
    made.color = mix(made.color, vec3(0.085, 0.08, 0.075) * (0.7 + 0.8 * stud + 0.4 * fine.g), rim);
    made.color *= 1.0 - 0.8 * (rim - lid) * step(round_, 0.36);
    made.rough = mix(made.rough, 0.42, rim);
    strength *= 1.0 - rim;
  }

  made.rough = clamp(made.rough, 0.25, 1.0);
  made.normal = normalize(face * max(bump.z, 0.05) + (u * bump.x + v * bump.y) * strength * step(0.5, face.y));
  return made;
}
`;

export const ROAD_TOP = /* glsl */ `${TARMAC}
void make(vec3 paint) {
  Tarmac made = tarmac(vFace, paint);
  madeColor = made.color;
  madeRough = made.rough;
  madeNormal = made.normal;
}`;

export const LINES = /* glsl */ `${TARMAC}
void make(vec3 paint) {
  Tarmac made = tarmac(vFace, vec3(0.069, 0.075, 0.084));
  vec2 p = vec2(vPlace.x, -vPlace.z);
  float grit = 0.5 * texture2D(noise, p / 1.5625).a + 0.5 * texture2D(noise, p / 6.25).a;
  float gone = texture2D(noise, p / 12.5).b;
  // It goes first off the grains that stand up, and where the wheels pass.
  float left = 0.86 - 0.42 * made.track - 0.5 * smoothstep(0.35, 0.8, gone) + (grit - 0.5) * 1.3;
  vec2 edge = (vSize.xz * 0.5 - abs(vPlace.xz - vMiddle.xz)) / 0.035;
  left -= 0.55 * (1.0 - clamp(min(edge.x, edge.y), 0.0, 1.0)) * grit;
  float cover = smoothstep(0.22, 0.42, left) * (1.0 - made.crack);
  madeColor = mix(made.color, vec3(0.66, 0.65, 0.6) * (0.75 + 0.35 * grit), cover * 0.94);
  madeRough = mix(made.rough, 0.62, cover);
  madeNormal = normalize(mix(made.normal, vFace, cover * 0.5));
}`;

/** Paving on the flat of the pavement, stone at the kerb. */
export const PAVING = /* glsl */ `${PHOTO}
void make(vec3 paint) {
  vec3 u; vec3 v;
  lay(vFace, u, v);
  vec2 flat_ = vec2(dot(vPlace, u), dot(vPlace, v));
  vec4 blots = texture2D(noise, flat_ / 25.0);
  vec4 fine = texture2D(noise, flat_ / 6.25);

  if (vSize.x < 0.4) {
    float joint = abs(fract(vPlace.z + 0.5) - 0.5);
    float gap = 1.0 - smoothstep(0.006, 0.012 + fwidth(vPlace.z), joint);
    madeColor = paint * vec3(0.62, 0.61, 0.6) * (0.65 + 0.35 * fine.a + 0.35 * blots.r) * (1.0 - 0.7 * gap);
    // Tires have rubbed the side toward the road.
    madeColor *= vFace.y > 0.5 ? 1.0 : 0.62;
    madeRough = 0.8;
    return;
  }

  vec2 uv = flat_ / photoAcross;
  vec3 photo = texture2D(photoColor, uv).rgb;
  madeColor = paint * vec3(0.8, 0.775, 0.74) * toneOf(photo, 0.35) * (0.62 + 0.5 * blots.r);
  float stain = smoothstep(0.55, 0.85, fine.r * 0.5 + blots.b * 0.6);
  madeColor *= 1.0 - 0.35 * stain;
  // Gum, trodden flat.
  vec2 spot = floor(vec2(flat_.x, ring(flat_.y)) * 2.0);
  float gum = length(fract(flat_ * 2.0) - 0.5 - (vec2(hash(spot), hash(spot + 7.0)) - 0.5) * 0.7);
  madeColor *= 1.0 - 0.4 * step(0.8, hash(spot + 3.0)) * (1.0 - smoothstep(0.04, 0.06 + fwidth(gum), gum));
  madeRough = clamp(texture2D(photoRough, uv).g * 0.97 - 0.12 * stain, 0.3, 1.0);
  madeNormal = bumped(photoRelief, uv, 1.2, vFace, u, v);
}`;

/** What a pane of glass and the room behind it have in common, for windows and shops. */
const PANE = /* glsl */ `
struct Look { vec2 half_; vec2 at; vec3 ray; vec3 u; vec3 v; vec3 n; bool side; float lot; };

/** Where on the opening one looks in, and which way: x along the wall, y up, z into the house. */
Look look() {
  Look made;
  made.n = normalize(vFace);
  made.v = vec3(0.0, 1.0, 0.0);
  lay(made.n, made.u, made.v);
  // The box a pane is made of is thin: only its broad side is the window.
  vec3 deep = vSize.x < vSize.z ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  made.side = abs(dot(made.n, deep)) < 0.5;
  made.half_ = vec2(dot(abs(made.u), vSize), vSize.y) * 0.5;
  vec3 from = vPlace - vMiddle;
  made.at = vec2(dot(from, made.u), from.y);
  vec3 way = normalize(vWorld - cameraPosition);
  made.ray = vec3(dot(way, made.u), way.y, max(-dot(way, made.n), 0.02));
  made.lot = hash(floor(vec2(vMiddle.x * 3.0 + vMiddle.y * 7.0, ring(vMiddle.z) * 2.0 + 0.25)));
  return made;
}

/** The wall is thick: true where the look ends on the side of the opening before it gets to the glass. */
bool reveal(Look see, float thick, vec3 stone) {
  vec2 left = (sign(see.ray.xy) * see.half_ - see.at) / (abs(see.ray.xy) + 1e-4) * sign(see.ray.xy);
  float reach = min(left.x, left.y);
  float in_ = reach * see.ray.z;
  if (in_ >= thick) { return false; }
  bool upright = left.x < left.y;
  madeNormal = upright ? -sign(see.ray.x) * see.u : -sign(see.ray.y) * see.v;
  // Under the lintel it is darkest, on the sill lightest.
  float shade = upright ? 0.62 : (see.ray.y > 0.0 ? 0.38 : 0.85);
  madeColor = stone * shade * mix(1.0, 0.55, in_ / thick);
  madeRough = 0.85;
  return true;
}

float bar(float x, float half_, float soft) { return 1.0 - smoothstep(half_ - soft, half_ + soft, abs(x)); }

struct Room { vec3 at; vec3 face; float gone; };
/** Where a look ends in a box of a room, its middle at x 0 and the glass at z 0. */
Room into(vec3 from, vec3 ray, vec3 low, vec3 high) {
  vec3 to = mix(low, high, step(0.0, ray));
  vec3 left = (to - from) / (ray + sign(ray) * 1e-5 + 1e-6);
  Room made;
  made.gone = min(left.x, min(left.y, left.z));
  made.at = from + ray * made.gone;
  made.face = made.gone == left.x ? vec3(1.0, 0.0, 0.0) : (made.gone == left.y ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0));
  return made;
}
`;

export const WINDOW = /* glsl */ `${PANE}${ROOMLIGHT}
void make(vec3 paint) {
  Look see = look();
  vec3 frame = see.lot < 0.62 ? vec3(0.62, 0.61, 0.57) : (see.lot < 0.82 ? vec3(0.13, 0.08, 0.05) : vec3(0.08, 0.1, 0.1));
  bool wide = see.half_.x > 1.6;
  if (wide) { frame = vec3(0.1, 0.11, 0.12); }
  if (see.side) { madeColor = frame * 0.6; return; }
  if (reveal(see, wide ? 0.1 : 0.2, wide ? vec3(0.2, 0.21, 0.22) : vec3(0.5, 0.47, 0.42))) { return; }

  float thick = wide ? 0.1 : 0.2;
  vec2 glass = see.at + see.ray.xy / see.ray.z * thick;
  vec2 soft = fwidth(glass) * 0.75 + 0.002;
  float cells = wide ? floor(see.half_.x * 2.0 / 1.7 + 0.5) : 1.0;
  float each = see.half_.x * 2.0 / cells;
  float cell = floor((glass.x + see.half_.x) / each);
  float inCell = glass.x + see.half_.x - (cell + 0.5) * each;

  // Frame: round the edge, a post, and a bar where the top light opens.
  float wood = max(bar(abs(inCell) - each * 0.5, 0.06, soft.x), bar(abs(glass.y) - see.half_.y, 0.065, soft.y));
  if (!wide) {
    float bars = see.lot * 7.0;
    wood = max(wood, bar(glass.x, 0.032, soft.x) * step(1.0, bars));
    wood = max(wood, bar(glass.y - see.half_.y * (bars < 4.0 ? 0.0 : 0.38), 0.035, soft.y));
  }

  // The room: as wide as the window's bay, its floor under the sill.
  float home = wide ? hash(vec2(see.lot * 91.0, floor(cell / 2.0))) : see.lot;
  float lots = hash(vec2(home * 57.0, 3.0));
  float roomWide = wide ? each * 2.0 : max(3.2, see.half_.x * 2.0 + 1.5);
  float middle = wide ? (floor(cell / 2.0) * 2.0 + 1.0) * each - see.half_.x : (lots - 0.5) * 1.1;
  vec3 from = vec3(glass.x - middle, glass.y, 0.0);
  Room room = into(from, see.ray, vec3(-roomWide * 0.5, -see.half_.y - 0.85, -0.01), vec3(roomWide * 0.5, see.half_.y + 0.4, 3.8));
  vec3 paper = mix(mix(vec3(0.62, 0.52, 0.36), vec3(0.42, 0.52, 0.46), step(0.35, lots)), vec3(0.66, 0.6, 0.54), step(0.65, lots));
  vec3 seen = paper;
  if (room.face.y > 0.5) { seen = room.at.y > 0.0 ? vec3(0.8, 0.78, 0.74) : vec3(0.3, 0.18, 0.1) * (0.8 + 0.4 * step(0.5, fract(room.at.x * 4.0))); }
  if (room.face.z > 0.5) {
    // At the back a door, a picture and a cupboard.
    vec2 q = room.at.xy - vec2(0.0, -see.half_.y - 0.85);
    float door = step(abs(q.x - (lots - 0.5) * 2.0), 0.45) * step(q.y, 2.05);
    float art = step(abs(q.x + (lots - 0.5) * 1.6), 0.36) * step(abs(q.y - 1.75), 0.26);
    float chest = step(abs(q.x + 0.8 - lots), 0.6) * step(q.y, 1.0 + lots);
    seen = mix(seen, vec3(0.6, 0.57, 0.5), door);
    seen = mix(seen, vec3(0.12 + lots * 0.3, 0.2, 0.32 - lots * 0.2), art);
    seen = mix(seen, vec3(0.17, 0.09, 0.05), chest);
  }
  // Day comes in at the window and is lost toward the back; in some rooms a lamp is on.
  vec3 hangs = vec3(0.0, see.half_.y - 0.2, 1.9);
  vec3 bulb = room.at - hangs;
  #ifdef NIGHT
    // In an office whole floors are dark but for a room or two.
    vec3 light = roomlight(home, wide ? (hash(vec2(see.lot * 23.0, 1.0)) < 0.42 ? 0.8 : 0.1) : 0.5);
    if (wide) { light = vec3(lumOf(light)) * vec3(0.78, 0.95, 1.08); }
    seen *= vec3(0.016, 0.02, 0.034) + light * (0.42 + 2.3 / (0.7 + dot(bulb, bulb)));
    // The lamp itself: a globe, or panels in the ceiling of an office.
    if (wide) {
      vec2 panel = abs(vec2(fract(room.at.x / 1.5) - 0.5, fract(room.at.z / 1.6) - 0.5));
      seen += light * 2.2 * step(0.5, room.face.y) * step(0.0, room.at.y) * step(max(panel.x, panel.y * 0.6), 0.2);
    } else {
      float near = dot(hangs - from, see.ray);
      seen += light * 3.0 * smoothstep(0.17, 0.12, length(from + see.ray * near - hangs)) * step(near, room.gone);
    }
    // From afar a room is no more than its light, or its corners would glitter.
    float speck = smoothstep(0.12, 0.5, max(fwidth(glass.x), fwidth(glass.y)));
    seen = mix(seen, light * 0.6, speck);
  #else
    float day = mix(0.5, 0.1, clamp(room.at.z / 3.0, 0.0, 1.0));
    float on = step(0.74, hash(vec2(home * 31.0, 9.0)));
    seen *= vec3(0.85, 0.95, 1.05) * day + vec3(1.0, 0.68, 0.36) * on * 0.9 / (0.5 + dot(bulb, bulb));
  #endif

  // Curtains, or a blind part of the way down, hang just behind the glass.
  vec2 cloth = glass + see.ray.xy / see.ray.z * 0.1;
  float dress_ = hash(vec2(home * 13.0, 5.0));
  if (wide) {
    float drop = see.half_.y * (1.0 - 1.5 * hash(vec2(home * 17.0, 2.0)));
    float slat = 0.72 + 0.28 * smoothstep(0.2, 0.5, abs(fract(cloth.y * 16.0) - 0.5));
    vec3 blind = vec3(0.42, 0.42, 0.39) * slat;
    #ifdef NIGHT
      blind *= vec3(0.02) + light * 0.75;
    #endif
    seen = mix(seen, blind, step(drop, cloth.y) * step(0.35, dress_));
  } else if (dress_ < 0.72) {
    float open = see.half_.x * mix(0.25, 0.85, hash(vec2(home * 19.0, 4.0)));
    float fold = 0.78 + 0.22 * sin(cloth.x * 44.0 + sin(cloth.y * 1.3 + home * 9.0));
    vec3 stuff = mix(vec3(0.6, 0.58, 0.53), vec3(0.5, 0.24 + lots * 0.2, 0.17 + lots * 0.12), step(0.42, dress_));
    vec3 hung = stuff * fold * 0.62;
    #ifdef NIGHT
      // Some have drawn them, and the light comes through the cloth, most where the lamp is behind it.
      open *= step(0.45, hash(vec2(home * 83.0, 7.0)));
      vec2 behind = cloth - vec2(middle, hangs.y);
      hung *= vec3(0.03) + light * (0.5 + 1.9 / (1.0 + dot(behind, behind) * 1.3));
    #endif
    seen = mix(seen, hung, step(open, abs(cloth.x)));
  }

  float under = 1.0 - 0.45 * smoothstep(see.half_.y - 0.45, see.half_.y, glass.y);
  float dust = 0.5 * texture2D(noise, (vPlace.zy + vPlace.xx) / 6.25).g;
  madeColor = mix(vec3(0.012 + 0.02 * dust), frame * under, wood);
  madeRough = mix(0.045 + 0.12 * dust, 0.55, wood);
  madeGlow = seen * 0.62 * under * (1.0 - wood);
  // No two panes hang quite true, so each mirrors a bit of sky of its own.
  float tilt = hash(vec2(see.lot * 77.0, cell));
  madeNormal = normalize(see.n + (see.u * (tilt - 0.5) + see.v * (fract(tilt * 7.0) - 0.5)) * 0.035 * (1.0 - wood));
}`;

export const SHOP = /* glsl */ `${PANE}
void make(vec3 paint) {
  Look see = look();
  vec3 frame = vec3(0.075, 0.08, 0.085);
  if (see.side) { madeColor = frame; return; }
  if (reveal(see, 0.14, vec3(0.2, 0.2, 0.2))) { return; }

  vec2 glass = see.at + see.ray.xy / see.ray.z * 0.14;
  vec2 soft = fwidth(glass) * 0.75 + 0.002;
  bool door = see.half_.x < 0.6;
  float floor_ = door ? -see.half_.y : -see.half_.y - 0.55;
  float wood = max(bar(abs(glass.x) - see.half_.x, 0.05, soft.x), bar(abs(glass.y) - see.half_.y, 0.06, soft.y));
  if (door) {
    wood = max(wood, bar(glass.y + see.half_.y - 0.16, 0.16, soft.y));
    wood = max(wood, bar(glass.y - see.half_.y + 0.52, 0.035, soft.y));
    wood = max(wood, bar(glass.x - 0.32, 0.018, soft.x) * step(abs(glass.y + 0.1), 0.3));
  }

  float wide = max(see.half_.x * 2.0 + 0.6, 2.6);
  vec3 from = vec3(glass, 0.0);
  Room room = into(from, see.ray, vec3(-wide * 0.5, floor_, -0.01), vec3(wide * 0.5, see.half_.y + 0.35, 5.5));
  vec3 walls = mix(vec3(0.72, 0.68, 0.6), paint * 0.9, 0.4);
  vec3 seen = walls;
  float lot = floor(see.lot * 64.0);

  if (room.face.y > 0.5) {
    vec2 tile = floor(room.at.xz * 1.6);
    seen = room.at.y > 0.0 ? vec3(0.7) : mix(vec3(0.42, 0.38, 0.33), vec3(0.24, 0.21, 0.19), mod(tile.x + tile.y, 2.0));
    // Strip lights along the ceiling.
    if (room.at.y > 0.0) { seen += vec3(3.2, 2.9, 2.3) * step(abs(abs(room.at.x) - wide * 0.24), 0.07) * step(0.8, room.at.z) * step(room.at.z, 4.6); }
  } else {
    // Shelves full of goods, to the sides and at the back.
    vec2 q = vec2(room.face.x > 0.5 ? room.at.z : room.at.x, room.at.y - floor_);
    vec2 shelf = vec2(q.x / (0.13 + 0.16 * see.lot), q.y / 0.44);
    vec2 box = floor(shelf);
    float pick = hash(box + lot);
    vec2 in_ = fract(shelf);
    float tall = 0.35 + 0.5 * hash(box + lot + 5.0);
    // Each shop keeps to a color or two of its own.
    vec3 kind = 0.5 + 0.5 * cos(6.2832 * (hash(vec2(lot, 11.0)) + vec3(0.0, 0.33, 0.62)));
    #ifdef NIGHT
      kind = mix(vec3(lumOf(kind)), kind, 0.16);
    #else
      kind = mix(vec3(lumOf(kind)), kind, 0.45);
    #endif
    vec3 goods = mix(kind * 0.5, vec3(0.55, 0.5, 0.42), step(0.4, pick));
    goods = mix(goods, vec3(0.16, 0.13, 0.11), step(0.66, pick));
    goods = mix(goods, kind.zxy * 0.45, step(0.88, pick));
    vec3 stocked = mix(walls * 0.3, goods, step(in_.y, tall) * step(0.08, in_.x) * step(in_.x, 0.94));
    stocked = mix(stocked, vec3(0.24, 0.16, 0.1), step(0.93, in_.y));
    // Others have a paneled wall with pictures instead.
    vec3 bare_ = mix(vec3(0.24, 0.15, 0.09), walls * 0.85, step(1.0, q.y));
    vec2 art = vec2(fract(q.x / 1.5) - 0.5, q.y - 1.75);
    bare_ = mix(bare_, mix(kind * 0.4, vec3(0.5, 0.45, 0.36), hash(vec2(floor(q.x / 1.5), lot))), step(abs(art.x), 0.27) * step(abs(art.y), 0.3));
    seen = q.y > 2.25 ? walls : mix(bare_, stocked, step(0.42, hash(vec2(lot, 13.0))));
  }

  // What is set out behind the glass, on a step.
  if (!door) {
    vec3 on = from + see.ray * (0.75 / see.ray.z);
    float along_ = on.x / 0.62;
    float one = floor(along_);
    float pick = hash(vec2(one, lot + 2.0));
    float high = 0.3 + 0.75 * hash(vec2(one, lot + 6.0));
    float foot = on.y - (-see.half_.y + 0.12);
    float slim = 0.24 + 0.2 * hash(vec2(one, lot + 9.0));
    float shape = abs(fract(along_) - 0.5) - slim * (pick < 0.5 ? 1.0 : sqrt(max(0.0, 1.0 - pow(foot / high, 2.0))));
    vec3 ware = mix(vec3(0.42, 0.13, 0.1), mix(vec3(0.16, 0.27, 0.26), vec3(0.6, 0.54, 0.43), step(0.6, pick)), step(0.3, pick));
    float shown = step(foot, high) * step(0.0, foot) * step(shape, 0.0) * step(0.2, hash(vec2(one, lot)));
    seen = mix(seen, ware * (0.75 + 0.5 * smoothstep(0.0, high, foot)), shown);
    seen = mix(seen, vec3(0.4, 0.34, 0.26), step(foot, 0.0) * step(-0.14, foot));
  }

  float lamps = 0.55 + 0.45 * hash(vec2(lot, 8.0));
  seen *= vec3(1.0, 0.88, 0.68) * lamps * mix(1.0, 0.55, clamp(room.at.z / 5.5, 0.0, 1.0));
  #ifdef NIGHT
    // Open late, each in a light of its own; a few have shut and left one lamp on.
    float hue = hash(vec2(lot, 27.0));
    vec3 tint = hue < 0.55 ? vec3(1.0, 0.75, 0.47) : (hue < 0.8 ? vec3(1.0, 0.96, 0.92) : vec3(0.72, 0.98, 1.3));
    seen *= hash(vec2(lot, 21.0)) < 0.16 ? vec3(0.1, 0.12, 0.17) : tint * mix(9.5, 2.4, smoothstep(0.3, 5.0, room.at.z)) * (0.55 + 0.65 * smoothstep(-see.half_.y, see.half_.y, room.at.y));
  #endif
  float dust = texture2D(noise, (vPlace.zy + vPlace.xx) / 6.25).g;
  float under = 1.0 - 0.4 * smoothstep(see.half_.y - 0.4, see.half_.y, glass.y);
  madeColor = mix(vec3(0.012), frame * under, wood);
  madeRough = mix(0.04 + 0.07 * dust, 0.45, wood);
  madeGlow = seen * 0.4 * (1.0 - wood);
  madeNormal = see.n;
}`;

/** Steel and cloth: a color of its own, soiled by the weather. */
export const PLAIN = /* glsl */ `
uniform float rough;
uniform float rusty;
#ifdef NIGHT
  uniform vec3 shining;
#endif
void make(vec3 paint) {
  vec2 p = vec2(vPlace.x + vPlace.z, vPlace.y);
  vec4 fine = texture2D(noise, p / 3.125);
  float spot = smoothstep(0.62, 0.8, fine.b * 0.6 + texture2D(noise, p / 12.5).r * 0.5) * rusty;
  madeColor = paint * (0.78 + 0.44 * fine.g);
  madeColor = mix(madeColor, vec3(0.2, 0.075, 0.03) * (0.6 + fine.a), spot);
  madeRough = clamp(rough + (fine.a - 0.5) * 0.25 + spot * 0.3, 0.1, 1.0);
  #ifdef NIGHT
    // Of a lamp only the bright piece gives light: the glass, or the lens that is on.
    madeGlow = shining * step(0.7, max(paint.r, max(paint.g, paint.b)));
  #endif
}`;

/** A car's outside, by role: paint takes scratches, everything takes the dirt off the road. */
export const BODYWORK = /* glsl */ `
uniform float rough;
uniform float scratched;
uniform float soiled;
uniform float lit;
void make(vec3 paint) {
  vec3 u; vec3 v;
  lay(vFace, u, v);
  // The marks of each car begin somewhere else.
  vec2 flat_ = vec2(dot(vPlace, u), dot(vPlace, v)) + vec2(vSeed * 3.7, vSeed * 1.9);
  vec4 fine = texture2D(noise, flat_ / 0.9);
  vec4 blots = texture2D(noise, flat_ / 3.4);
  // Deeper than it was mixed: the sun and the lacquer wash it out again.
  madeColor = paint * mix(vec3(1.0), paint / max(max(paint.r, max(paint.g, paint.b)), 0.02), 0.45);
  madeRough = rough;

  float mark = texture2D(marks, flat_ / 1.9).g * smoothstep(0.25, 0.55, blots.r) + 0.6 * texture2D(marks, flat_ / 0.8 + 0.4).g * smoothstep(0.45, 0.75, blots.g);
  // Corners and edges are what one scrapes with.
  vec3 edge = (vSize * 0.5 - abs(vPlace - vMiddle));
  float near = min(edge.x + step(0.5, abs(vFace.x)) * 9.0, min(edge.y + step(0.5, abs(vFace.y)) * 9.0, edge.z + step(0.5, abs(vFace.z)) * 9.0));
  float chip = smoothstep(0.62, 0.7, fine.b + 0.22 * (1.0 - smoothstep(0.0, 0.05, near)) - 0.1) * (1.0 - smoothstep(0.015, 0.05, near));
  float bare = clamp(max(smoothstep(0.08, 0.5, mark) * 0.9, chip), 0.0, 1.0) * scratched;
  madeColor = mix(madeColor, mix(vec3(0.62, 0.6, 0.57), vec3(0.16, 0.12, 0.1), chip), bare * 0.85);
  madeRough = mix(madeRough, 0.65, bare);

  // Dirt climbs from below, higher behind the wheels, and dust lies on what faces up.
  float wheel = exp(-pow((abs(vPlace.z) - 1.25) / 0.55, 2.0)) * step(0.5, abs(vFace.x));
  float line = 0.52 + 0.2 * wheel + (blots.g - 0.5) * 0.3 + (fine.r - 0.5) * 0.12;
  float dirt = smoothstep(line + 0.22, line - 0.3, vPlace.y) * (0.72 + 0.28 * fine.b) * soiled;
  float splash = smoothstep(0.7, 0.8, fine.a) * smoothstep(1.05, 0.45, vPlace.y) * soiled;
  float dust = (vFace.y > 0.5 ? 0.07 : 0.05) * (0.5 + blots.b) * soiled;
  float all = clamp(max(dirt * 0.92, max(splash * 0.4, dust)), 0.0, 1.0);
  madeColor = mix(madeColor, vec3(0.16, 0.125, 0.09) * (0.7 + 0.6 * fine.a), all);
  madeRough = mix(madeRough, 0.95, all);
  madeGloss = (1.0 - all) * (1.0 - bare);
  #ifdef NIGHT
    // Tail lights, brighter when it brakes, and headlights.
    madeGlow = paint / max(paint.r, 0.01) * lit * (1.0 - dirt * 0.3) * (paint.r > 0.95 ? 13.0 : (paint.g > 0.5 ? 14.0 : 2.8));
  #else
    madeGlow = paint * lit * (1.0 - dirt * 0.6) * (paint.r > 0.95 ? 2.6 : 0.12);
  #endif
}`;
