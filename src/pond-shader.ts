export const pondDefaults = {
  strength: 0.72,
  radius: 0.26,
  speed: 0.36,
  viscosity: 1.15,
  damping: 1.45,
  refraction: 0.017,
  reflection: 0.20,
  ambientInterval: 3.4,
  fillIntensity: 0.88,
  mobileQuality: 0.78,
}
export type PondConfig = typeof pondDefaults
export const rippleCount = 8

export const pondVertex = `
attribute vec2 position;
varying vec2 uv;
void main() {
  uv = position * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`

export const PondRippleShader = `
precision highp float;
varying vec2 uv;
uniform sampler2D photo;
uniform vec2 cover;
uniform float aspect, time, fill;
uniform float radius, speed, viscosity, damping, refraction, reflection;
uniform vec4 drops[${rippleCount}];

const vec3 arcticReflection = vec3(169.0, 228.0, 247.0) / 255.0;
const vec3 arcticLight = vec3(77.0, 182.0, 214.0) / 255.0;
const vec3 arcticDepth = vec3(11.0, 42.0, 61.0) / 255.0;
const vec3 tealWaterline = vec3(46.0, 212.0, 199.0) / 255.0;

void main() {
  vec2 metric = vec2(aspect, 1.0);
  vec2 p = uv * metric;
  vec2 a = vec2(8.0, 13.0);
  vec2 b = vec2(-13.0, 9.0);
  vec2 slope = 0.11 * a / 13.0 * cos(dot(p,a) - time * 0.82)
             + 0.075 * b / 13.0 * cos(dot(p,b) + time * 1.03);

  // Add radial height gradients before refraction so wave trains interfere.
  for (int i = 0; i < ${rippleCount}; i++) {
    if (drops[i].w == 0.0) continue;
    float age = time - drops[i].z;
    vec2 delta = p - drops[i].xy * metric;
    float r = length(delta);
    float lag = age * speed - r;
    float width = radius * (1.0 + age * viscosity * 0.22);
    if (lag <= -0.025 || lag >= width) continue;
    float envelope = smoothstep(-0.025, 0.055, lag)
                   * (1.0 - smoothstep(width * 0.35, width, lag))
                   * smoothstep(0.0, 0.09, age)
                   * exp(-age * damping - r * viscosity);
    slope += delta / max(r, 0.015) * cos(lag * 93.0) * envelope * drops[i].w;
  }

  float surface = fill - 0.06 + 0.019 * sin(p.x * 9.0 - time * 1.6)
                               + 0.011 * sin(p.x * 17.0 + time * 1.1);
  float depth = surface - uv.y;
  float submerged = smoothstep(-0.009, 0.025, depth) * smoothstep(0.0, 0.09, fill);
  slope.x += submerged * 0.31 * sin(p.y * 37.0 + p.x * 8.0 - time * 1.9);
  vec2 sampleUV = (uv + slope * refraction / metric) * cover + (1.0 - cover) * vec2(0.86, 0.5);
  vec3 color = texture2D(photo, sampleUV).rgb;
  vec3 normal = normalize(vec3(-slope, 1.0));
  float shine = pow(max(0.0, dot(normal, normalize(vec3(-0.31, 0.30, 1.0)))), 32.0);
  color += arcticReflection * shine * reflection;

  if (submerged > 0.0) {
    float rays = pow(0.5 + 0.5 * sin(p.x * 22.0 + depth * 7.0 + sin(time * 0.47)), 8.0);
    vec2 grid = vec2(p.x * 13.0, uv.y * 8.0 - time * 0.44);
    vec2 cell = floor(grid);
    vec2 offset = vec2(sin(dot(cell, vec2(2.3, 7.1))), cos(dot(cell, vec2(5.3, 2.1)))) * 0.24;
    float bubbleRadius = 0.022 + 0.019 * fract(sin(cell.x * 21.7 + cell.y * 40.3) * 317.4);
    float bubble = 1.0 - smoothstep(0.004, 0.016, abs(length((fract(grid) - 0.5 - offset) * vec2(1.0, 1.62)) - bubbleRadius));
    vec3 underwater = color * vec3(0.54, 0.86, 0.96) + arcticDepth * 0.48
                    + arcticLight * rays * exp(-depth * 5.0) * 0.12 + arcticReflection * bubble * 0.12;
    color = mix(color, underwater, submerged * 0.82);
  }
  color += tealWaterline * exp(-abs(depth) * 195.0) * smoothstep(0.02, 0.16, fill) * 0.21;
  gl_FragColor = vec4(color, 1.0);
}`
