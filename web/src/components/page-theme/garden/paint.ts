import type { Dye, Dyes } from "@/lib/dyes";
import { linearOf } from "@/lib/oklab";
import { type Listed, SHADOW, type Stages } from "./plants";

export type Canvas = HTMLCanvasElement | OffscreenCanvas;

export const asPicture = (canvas: Canvas): Promise<Blob> =>
  "convertToBlob" in canvas
    ? canvas.convertToBlob({ quality: 0.86, type: "image/webp" })
    : new Promise((done, fail) =>
        canvas.toBlob(
          (blob) => (blob ? done(blob) : fail(new Error("No picture."))),
          "image/webp",
          0.86,
        ),
      );

export type Owner = { again?: () => void };

type Texture = { of: WebGLTexture; wide: number; high: number };
type Target = { wide: number; high: number; up: 1 | -1 };
type Shape = Pick<Listed, "h" | "hull" | "root" | "w">;

// in the canvas's own pixels, with y running up
export type Standing = {
  x: number;
  y: number;
  unit: number;
  flip?: boolean;
  dim?: number;
  haze?: number;
  soft?: number;
  shown?: number;
  turn?: number;
  bend?: number;
  soil?: [number, number];
  dusk?: [number, number];
};

const ROWS = 12;
const WHOLE = Array.from({ length: ROWS + 1 }, () => [0, 1000]).flat();
const NOWHERE: [number, number] = [-2, -1];
const GOLD = "#e9c872";

const ACROSS = `#version 300 es
in vec2 at;
out vec2 uv;
void main() {
  uv = at;
  gl_Position = vec4(at * 2. - 1., 0., 1.);
}`;

// pictures hold three maps below each other: light, parts of the plant and, half as large, shade
const TALL = 2.5;

const DYE = `#version 300 es
precision highp float;
uniform sampler2D plant;
uniform vec2 room, pixel;
uniform vec3 shade, tip, base, leaf, gold;
in vec2 uv;
out vec4 color;
vec3 lit(float high, float steep, vec3 dye) {
  return high * exp(steep * log(clamp(dye, .006, .95) / .92));
}
float under(vec2 to, float wide, float level) {
  float sum = 0.;
  for (int n = 0; n < 14; n++) {
    float turn = float(n) * 2.39996;
    vec2 near = to + vec2(cos(turn), sin(turn)) * sqrt((float(n) + .5) / 14.) * wide * shade.xy;
    vec2 inside = step(vec2(0.), near) * step(near, vec2(1.));
    near.y = min(near.y, 1. - exp2(level) * pixel.y) / ${TALL.toFixed(1)};
    sum += textureLod(plant, near, level).a * inside.x * inside.y;
  }
  return sum / 14.;
}
void main() {
  vec2 to = (uv - room) / (1. - 2. * room);
  vec2 inside = step(vec2(0.), to) * step(to, vec2(1.));
  vec2 on = clamp(to, pixel, 1. - pixel);
  vec4 one = texture(plant, vec2(on.x, on.y / ${TALL.toFixed(1)}));
  one.a *= inside.x * inside.y;
  float part = texture(plant, vec2(on.x, (1. + on.y) / ${TALL.toFixed(1)})).r;
  float steep = 3. * texture(plant, vec2(on.x * .5, (2. + on.y * .5) / ${TALL.toFixed(1)})).r;
  float high = one.r * one.r * 2.6;
  float green = clamp(1. - part / .2, 0., 1.), dust = clamp((part - .8) / .2, 0., 1.);
  vec3 petal = lit(high, steep, mix(tip, base, clamp((part - .2) / .6, 0., 1.)));
  vec3 light = (petal * (1. - green - dust) + lit(high, steep, leaf) * green * .62 + lit(high, steep, gold) * dust) * 1.65;
  light = light * (1. + light / 9.) / (1. + light);
  light = mix(light * 12.92, 1.055 * pow(light, vec3(1. / 2.4)) - .055, step(.0031308, light));
  float dark = 0.;
  if (shade.z > 0.) {
    float wide = under(to - vec2(.05, .09) * shade.xy, .2, shade.z);
    float near = under(to - vec2(.02, .03) * shade.xy, .06, max(0., shade.z - 1.5));
    dark = 1. - (1. - .62 * wide) * (1. - .5 * near);
  }
  color = vec4(clamp(light, 0., 1.) * one.a, one.a + (1. - one.a) * dark);
}`;

const STAND = `#version 300 es
in vec2 at;
uniform vec2 stage, hull[${ROWS + 1}];
uniform vec4 box, lean;
uniform float up;
out vec2 uv, spot;
void main() {
  vec2 reach = hull[int(at.y * ${ROWS}. + .5)];
  float across = mix(reach.x, reach.y, at.x);
  float way = lean.x + lean.y * at.y, middle = lean.x + lean.y * at.y * .5;
  spot = box.xy + box.w * at.y * vec2(sin(middle), cos(middle))
    + (across - lean.z) * lean.w * box.z * vec2(cos(way), -sin(way));
  uv = vec2(across, 1. - at.y);
  gl_Position = vec4((spot / stage * 2. - 1.) * vec2(1., up), 0., 1.);
}`;

const SHOWN = `
uniform vec4 look, fade;
in vec2 uv, spot;
out vec4 color;
float ramp(float from, float to, float at) {
  float part = clamp((at - from) / (to - from), 0., 1.);
  return part * part * (3. - 2. * part);
}
void show(vec4 one) {
  vec3 seen = mix(one.rgb * look.x, vec3(.035, .05, .05) * one.a, look.y);
  float there = ramp(fade.x, fade.y, spot.y) * mix(.3, 1., ramp(fade.z, fade.w, spot.x));
  color = vec4(seen, one.a) * look.z * there;
}`;

const STILL = `#version 300 es
precision highp float;
uniform sampler2D plant;
${SHOWN}
void main() { show(texture(plant, uv, look.w)); }`;

const GROWING = `#version 300 es
precision highp float;
uniform sampler2D plant, moves;
uniform vec4 cells, grid;
${SHOWN}
void main() {
  vec2 inside = clamp(uv, .004, .996);
  vec2 move = (texture(moves, (cells.xy + inside) * grid.xy).rg * 2. - 1.) * grid.z;
  vec4 from = texture(plant, (cells.xy + clamp(inside - move * grid.w, .004, .996)) * grid.xy);
  vec4 to = texture(plant, (cells.zw + clamp(inside + move * (1. - grid.w), .004, .996)) * grid.xy);
  show(mix(from, to, grid.w));
}`;

class Program {
  #places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    readonly gl: WebGL2RenderingContext,
    readonly of: WebGLProgram,
  ) {}

  #place(name: string) {
    let place = this.#places.get(name);
    if (place === undefined) {
      place = this.gl.getUniformLocation(this.of, name);
      this.#places.set(name, place);
    }
    return place;
  }

  use() {
    // biome-ignore lint/correctness/useHookAtTopLevel: This is WebGL's own call and not one of React's.
    this.gl.useProgram(this.of);
  }

  texture(name: string, at: number) {
    this.gl.uniform1i(this.#place(name), at);
  }

  set(name: string, ...values: number[]) {
    const { gl } = this;
    const to = this.#place(name);
    if (values.length === 1) gl.uniform1f(to, values[0]);
    else if (values.length === 2) gl.uniform2fv(to, values);
    else if (values.length === 3) gl.uniform3fv(to, values);
    else gl.uniform4fv(to, values);
  }

  hull(edges: number[]) {
    this.gl.uniform2fv(
      this.#place("hull"),
      edges.map((edge) => edge / 1000),
    );
  }
}

type Programs = { dye: Program; growing: Program; still: Program };

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// the shaders are built side by side, so a slow graphics driver doesn't hold up the page
async function programs(gl: WebGL2RenderingContext): Promise<Programs> {
  const made = [
    [ACROSS, DYE],
    [STAND, STILL],
    [STAND, GROWING],
  ].map((parts) => {
    const one = gl.createProgram();
    parts.forEach((text, at) => {
      const part = gl.createShader(
        at ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER,
      ) as WebGLShader;
      gl.shaderSource(part, text);
      gl.compileShader(part);
      gl.attachShader(one, part);
    });
    gl.bindAttribLocation(one, 0, "at");
    gl.linkProgram(one);
    return one;
  });
  const beside = gl.getExtension("KHR_parallel_shader_compile");
  while (
    beside &&
    !gl.isContextLost() &&
    !made.every((one) =>
      gl.getProgramParameter(one, beside.COMPLETION_STATUS_KHR),
    )
  )
    await pause(6);
  const [dye, still, growing] = made.map((one) => {
    if (!gl.getProgramParameter(one, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(one) || "The canvas was lost.");
    const done = new Program(gl, one);
    done.use();
    done.texture("plant", 0);
    done.texture("moves", 1);
    return done;
  });
  return { dye, growing, still };
}

export class Paint {
  #held = new Map<string, Texture>();
  #needs = new Map<Owner, Set<string>>();
  #last: Promise<void> = Promise.resolve();
  #to: Target;

  private constructor(
    readonly canvas: Canvas,
    readonly gl: WebGL2RenderingContext,
    readonly slow: boolean,
    private by: Programs,
  ) {
    this.#to = { high: canvas.height, up: 1, wide: canvas.width };
    this.#ready();
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.#held.clear();
    });
    canvas.addEventListener("webglcontextrestored", async () => {
      this.by = await programs(gl);
      this.#ready();
      for (const who of this.#needs.keys()) who.again?.();
    });
  }

  static async on(canvas: Canvas): Promise<Paint> {
    const ask = (quick: boolean) =>
      canvas.getContext("webgl2", {
        antialias: false,
        depth: false,
        failIfMajorPerformanceCaveat: quick,
        powerPreference: "low-power",
        stencil: false,
      }) as WebGL2RenderingContext | null;
    const quick = ask(true);
    const gl = quick ?? ask(false);
    if (!gl) throw new Error("This browser can't draw the garden.");
    return new Paint(canvas, gl, !quick, await programs(gl));
  }

  #ready() {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const corners = [0, 0, 1, 0, 0, 1, 1, 1];
    for (let row = 0; row <= ROWS; row += 1)
      corners.push(0, row / ROWS, 1, row / ROWS);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }

  get lost() {
    return this.gl.isContextLost();
  }

  // privacy settings that hide the graphics chip leave room for small pictures only
  get narrow() {
    return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) < 4096;
  }

  // beds that want the same plants wait for each other, so each plant is dyed once
  inTurn(work: () => Promise<void>): Promise<void> {
    const done = this.#last.then(work);
    this.#last = done.catch(() => {});
    return done;
  }

  need(who: Owner, keys?: Set<string>) {
    if (keys) this.#needs.set(who, keys);
    else this.#needs.delete(who);
    const needs = [...this.#needs.values()];
    for (const [key, one] of this.#held) {
      if (needs.some((some) => some.has(key))) continue;
      this.gl.deleteTexture(one.of);
      this.#held.delete(key);
    }
    if (!this.#held.size) this.size(4, 4);
  }

  end() {
    this.#needs.clear();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  size(wide: number, high: number) {
    if (this.canvas.width !== wide) this.canvas.width = wide;
    if (this.canvas.height !== high) this.canvas.height = high;
  }

  clear() {
    const { canvas, gl } = this;
    this.#onto({ high: canvas.height, up: 1, wide: canvas.width });
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  #onto(to: Target, of?: WebGLTexture) {
    const { gl } = this;
    this.#to = to;
    const frame = of ? gl.createFramebuffer() : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    if (of)
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        of,
        0,
      );
    gl.viewport(0, 0, to.wide, to.high);
    gl.enable(gl.BLEND);
    return frame;
  }

  has(key: string) {
    return this.#held.has(key);
  }

  #texture(wide: number, high: number, copies: boolean, from?: ImageBitmap) {
    const { gl } = this;
    const { RGBA, RGBA8, TEXTURE_2D, UNSIGNED_BYTE } = gl;
    const of = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(TEXTURE_2D, of);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(
      TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      copies ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    if (from) gl.texImage2D(TEXTURE_2D, 0, RGBA8, RGBA, UNSIGNED_BYTE, from);
    else
      gl.texImage2D(
        TEXTURE_2D,
        0,
        RGBA8,
        wide,
        high,
        0,
        RGBA,
        UNSIGNED_BYTE,
        null,
      );
    if (from && copies) gl.generateMipmap(TEXTURE_2D);
    return { high, of, wide };
  }

  hold(key: string, from: ImageBitmap) {
    if (this.#held.has(key)) return;
    this.#held.set(key, this.#texture(from.width, from.height, false, from));
  }

  keep(key: string, wide: number, high: number, draw: () => void) {
    const { gl } = this;
    const one = this.#texture(wide, high, true);
    const frame = this.#onto({ high, up: -1, wide }, one.of);
    gl.clear(gl.COLOR_BUFFER_BIT);
    draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, one.of);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#held.set(key, one);
  }

  dye(
    key: string,
    from: ImageBitmap,
    leaf: Dyes["leaf"],
    [tip, base]: Dye,
    { room: unit = 0, scale = 1 } = {},
  ) {
    if (this.#held.has(key)) return;
    const { gl } = this;
    const copies = unit > 0;
    const tall = from.height / TALL;
    const plain = this.#texture(
      from.width,
      from.height,
      copies || scale < 1,
      from,
    );
    const room = SHADOW * unit;
    const full = [from.width + room * 2, tall + room * 2];
    const [wide, high] = full.map((one) => Math.round(one * scale));
    const one = this.#texture(wide, high, copies);
    const frame = this.#onto({ high, up: 1, wide }, one.of);
    gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, plain.of);
    const by = this.by.dye;
    by.use();
    by.set("room", room / full[0], room / full[1]);
    by.set("pixel", 1 / from.width, 1 / tall);
    by.set(
      "shade",
      unit / from.width,
      unit / tall,
      unit ? Math.max(1, Math.log2(unit * 0.07)) : 0,
    );
    by.set("tip", ...linearOf(tip));
    by.set("base", ...linearOf(base));
    by.set("leaf", ...linearOf(leaf));
    by.set("gold", ...linearOf(GOLD));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(plain.of);
    if (copies) {
      gl.bindTexture(gl.TEXTURE_2D, one.of);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    this.#held.set(key, one);
  }

  #stand(by: Program, shape: Shape, hull: number[], at: Standing, room = 0) {
    const { gl } = this;
    const { high, up, wide } = this.#to;
    const across = shape.w + room * 2;
    by.use();
    by.set("stage", wide, high);
    by.set("up", up);
    by.hull(hull);
    by.set(
      "box",
      at.x,
      at.y - room * at.unit,
      across * at.unit,
      (shape.h + room * 2) * at.unit,
    );
    by.set(
      "lean",
      at.turn ?? 0,
      at.bend ?? 0,
      (shape.root * shape.w + room) / across,
      at.flip ? -1 : 1,
    );
    by.set("look", at.dim ?? 1, at.haze ?? 0, at.shown ?? 1, at.soft ?? 0);
    by.set("fade", ...(at.soil ?? NOWHERE), ...(at.dusk ?? NOWHERE));
    gl.drawArrays(gl.TRIANGLE_STRIP, 4, (ROWS + 1) * 2);
  }

  #take(key: string, at = 0) {
    const { gl } = this;
    const one = this.#held.get(key);
    if (!one) return undefined;
    gl.activeTexture(gl.TEXTURE0 + at);
    gl.bindTexture(gl.TEXTURE_2D, one.of);
    return one;
  }

  still(key: string, shape: Shape, at: Standing) {
    if (this.#take(key))
      this.#stand(this.by.still, shape, shape.hull ?? WHOLE, at, SHADOW);
  }

  plain(key: string, shape: Shape, at: Standing) {
    if (this.#take(key)) this.#stand(this.by.still, shape, WHOLE, at);
  }

  growing(
    key: string,
    shape: Shape,
    { at: marks, far, hull, moves }: Omit<Stages, "from">,
    grown: number,
    at: Standing,
  ) {
    if (!this.#take(moves, 1) || !this.#take(key)) return;
    const by = this.by.growing;
    const wide = marks.length > 4 ? 3 : 2;
    const high = Math.ceil(marks.length / wide);
    let next = 1;
    while (next < marks.length - 1 && marks[next] < grown) next += 1;
    const from = next - 1;
    const part = (grown - marks[from]) / (marks[next] - marks[from]);
    by.use();
    by.set(
      "cells",
      from % wide,
      Math.floor(from / wide),
      next % wide,
      Math.floor(next / wide),
    );
    by.set("grid", 1 / wide, 1 / high, far, Math.min(1, Math.max(0, part)));
    this.#stand(by, shape, hull, at);
  }

  band(key: string, at: Standing) {
    const one = this.#take(key);
    if (!one) return;
    const wide = at.unit;
    const shape = { h: one.high / one.wide, root: 0, w: 1 };
    const first = (((at.x % wide) + wide) % wide) - wide;
    for (let x = first; x < this.#to.wide; x += wide)
      this.#stand(this.by.still, shape, WHOLE, { ...at, x });
  }
}
