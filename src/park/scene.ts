// Draws the park. Knows nothing about the page around it.
import atlas from './atlas.json';
import { PRINTS, type Crowd } from './crowd';
import { fixtures } from './figure';
import { PAVED, speciesOf, type Path, type Plan, type Species, type Tree } from './layout';
import { KINDS, type Look } from './season';
import { distance, type History } from './sim';
import * as S from './shaders';

/** how freely each kind litters the ground by the end */
const SHED: Record<Species, number> = { plane: 0.42, maple: 0.62, locust: 0.66, cherry: 0.5, ginkgo: 0.78 };
const GOLD: Record<Species, number> = { plane: 0.1, maple: 0.15, locust: 0.8, cherry: 0, ginkgo: 1 };
const TILE = 1024;
const TILE_METRES = 21.3;
const SHEET = atlas.sheet as [number, number];
/** metres between readings of how far the path is, and how far away it still matters */
const FINE = 0.2;
const REACH = 1.7;

/** the same trees with their leaves on, and without */
export interface Sheets {
  leafy: Record<'light' | 'alpha' | 'leaves' | 'shade', ImageSource>;
  bare: Record<'light' | 'alpha' | 'shade', ImageSource>;
}
export type ImageSource = ImageBitmap | HTMLImageElement;

export interface View {
  /** metres: the stage plus the room trees need above and below it */
  x: number; y: number; w: number; h: number;
  /** device pixels */
  pw: number; ph: number;
}

export class Scene {
  private gl: WebGL2RenderingContext;
  private prog: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation> }> = {};
  private tex: Record<string, WebGLTexture> = {};
  private fbo: Record<string, WebGLFramebuffer> = {};
  private crowns!: WebGLVertexArrayObject;
  private shades!: WebGLVertexArrayObject;
  private bodies!: WebGLVertexArrayObject;
  private posts!: WebGLVertexArrayObject;
  private prints!: WebGLVertexArrayObject;
  private postParts = 0;
  private dressed = { leafy: false, bare: false };
  private snowed = '';
  private buf: Record<string, WebGLBuffer> = {};
  private empty!: WebGLVertexArrayObject;
  private view!: View;
  private plan!: Plan;
  private trees: Tree[] = [];
  private grid: [number, number] = [1, 1];
  private parts: number[] = [];
  private near: [Float32Array, Float32Array] = [new Float32Array(1), new Float32Array(1)];
  /** half widths: the path that is laid, and the last one while the grass closes over it */
  paved: [number, number] = [0, 0];
  /** 0 shows the current past, 1 the one before it */
  mix = 0;
  night = 0;
  /** fallen leaves: none when a tree is being drawn on its own */
  litter = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl2');
    this.gl = gl;
    this.program('merge', S.FILL, S.MERGE);
    this.program('boughs', S.FILL, S.BOUGHS);
    this.program('noise', S.FILL, S.NOISE);
    this.program('blade', S.BLADE_VS, S.BLADE_FS);
    this.program('litter', S.LITTER_VS, S.LITTER_FS);
    this.program('shade', S.SHADE_VS, S.SHADE_FS);
    this.program('print', S.PRINT_VS, S.PRINT_FS);
    this.program('ground', S.FULL, S.GROUND_FS);
    this.program('tree', S.TREE_VS, S.TREE_FS);
    this.program('cast', S.CAST_VS, S.CAST_FS);
    this.program('body', S.BODY_VS, S.BODY_FS);
    this.empty = gl.createVertexArray()!;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    this.sow();
    this.crowns = this.layout('crowns', [4, 4, 4, 4]);
    this.shades = this.layout('shades', [4, 4, 4]);
    this.bodies = this.layout('bodies', [4, 4, 4, 4, 4]);
    this.posts = this.layout('posts', [4, 4, 4, 4, 4]);
    this.prints = this.layout('prints', [4]);
  }

  // ---- plumbing

  private program(name: string, vs: string, fs: string) {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (import.meta.env.DEV && !gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(name, gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
    const u: Record<string, WebGLUniformLocation> = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i)!;
      const key = info.name.replace('[0]', '');
      u[key] = gl.getUniformLocation(p, info.name)!;
    }
    this.prog[name] = { p, u };
  }

  private use(name: string) {
    this.gl.useProgram(this.prog[name]!.p);
    return this.prog[name]!.u;
  }

  private bind(u: Record<string, WebGLUniformLocation>, map: Record<string, [string, number?]>) {
    const { gl } = this;
    let i = 0;
    for (const [name, [tex, target]] of Object.entries(map)) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(target ?? gl.TEXTURE_2D, this.tex[tex]!);
      if (u[name]) gl.uniform1i(u[name], i);
      i++;
    }
  }

  private texture(name: string, wrap: number, min: number, target: number = this.gl.TEXTURE_2D) {
    const { gl } = this;
    if (this.tex[name]) gl.deleteTexture(this.tex[name]!);
    const t = gl.createTexture()!;
    this.tex[name] = t;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(target, t);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
    if (target === gl.TEXTURE_3D) gl.texParameteri(target, gl.TEXTURE_WRAP_R, wrap);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  private target(name: string) {
    const { gl } = this;
    this.fbo[name] ??= gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[name]!);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex[name]!, 0);
  }

  private layout(name: string, sizes: number[]) {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    this.buf[name] = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[name]!);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    let at = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, at);
      gl.vertexAttribDivisor(i, 1);
      at += n * 4;
    });
    gl.bindVertexArray(null);
    return vao;
  }

  private fill(name: string, data: number[]) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf[name]!);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
  }

  // ---- textures made once

  private paint(name: string, w: number, h: number, wrap: number, draw: () => void) {
    const { gl } = this;
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.empty);
    this.texture(name, wrap, gl.LINEAR_MIPMAP_LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h);
    this.target(name);
    gl.viewport(0, 0, w, h);
    draw();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[name]!);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  /** the trees come in two sets, and most days only one of them is needed to begin with */
  dress<K extends keyof Sheets>(kind: K, sheets: Sheets[K]) {
    const { gl } = this;
    const { shade, ...grey } = sheets as Record<string, ImageSource>;
    for (const [k, source] of Object.entries(grey)) {
      this.texture(k, gl.CLAMP_TO_EDGE, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, source);
    }
    this.texture(kind === 'leafy' ? 'leafShade' : 'boughShade', gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, shade!);
    gl.generateMipmap(gl.TEXTURE_2D);
    const [prog, name] = kind === 'leafy' ? ['merge', 'crownSheet'] : ['boughs', 'boughSheet'];
    this.paint(name!, ...SHEET, gl.CLAMP_TO_EDGE, () => {
      this.bind(this.use(prog!), { uLight: ['light'], uLeaf: ['leaves'], uAlpha: ['alpha'] });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    for (const k of Object.keys(grey)) { gl.deleteTexture(this.tex[k]!); delete this.tex[k]; }
    this.dressed[kind] = true;
  }

  /** whether the trees can be drawn as they are on that day */
  ready = ({ leaves }: Look) => leaves.every((v) => (v <= 0 || this.dressed.leafy) && (v >= 1 || this.dressed.bare));

  private sow() {
    const { gl } = this;
    // stands in for whatever has not come yet
    for (const name of ['crownSheet', 'boughSheet', 'leafShade', 'boughShade', 'prints']) {
      this.texture(name, gl.CLAMP_TO_EDGE, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
    this.paint('noise', 512, 512, gl.REPEAT, () => { this.use('noise'); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    const scatter = (prog: string, n: number) => {
      const u = this.use(prog);
      this.bind(u, { uNoise: ['noise'] });
      if (prog === 'litter') { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        gl.uniform2f(u.uWrap!, x, y);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      }
    };
    this.paint('grass', TILE, TILE, gl.REPEAT, () => {
      gl.clearColor(0.3, 0.5, 0.5, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      scatter('blade', 230000);
    });
    this.paint('litter', TILE, TILE, gl.REPEAT, () => {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      scatter('litter', 11000);
    });
  }

  // ---- what stands where

  arrange(plan: Plan, view: View) {
    const { gl } = this;
    this.plan = plan;
    this.view = view;
    this.canvas.width = view.pw;
    this.canvas.height = view.ph;
    const q = view.pw / view.w > 34 ? 2 : 1;
    this.texture('cast', gl.CLAMP_TO_EDGE, gl.LINEAR);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, Math.ceil(view.pw / q), Math.ceil(view.ph / q));
    const [nx, ny] = this.cells;
    if (this.near[0].length !== nx * ny) {
      this.near = [new Float32Array(nx * ny).fill(REACH), new Float32Array(nx * ny).fill(REACH)];
      this.paved = [0, 0];
      this.texture('path', gl.CLAMP_TO_EDGE, gl.LINEAR);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG8, nx, ny);
      this.sendPath();
    }
    const lamps: number[] = [];
    this.postParts = fixtures(plan.lamps, lamps);
    this.fill('posts', lamps);
  }

  plant(trees: Tree[]) {
    // tall ones last, so their crowns lie over the short ones
    this.trees = [...trees].sort((a, b) => atlas.trees[a.name].tall * a.k - atlas.trees[b.name].tall * b.k);
    const crowns: number[] = [];
    const shades: number[] = [];
    for (const t of this.trees) {
      const m = atlas.trees[t.name];
      const k = t.k * (t.grown ?? 1);
      const box = (b: number[]) => b.map((v) => v * k);
      const at = [t.x, t.y, t.flip ? 1 : 0, m.R * k];
      const kind = KINDS.indexOf(speciesOf(t));
      crowns.push(...box(m.crown), ...m.uv, kind, t.turn, (t.x * 0.37 + t.y * 0.71) % 1, 1, ...at);
      shades.push(...box(m.shade), ...m.shadeUv, ...at.slice(0, 3), kind);
    }
    this.fill('crowns', crowns);
    this.fill('shades', shades);
  }

  /** lay a path from nothing, or with `more`, carry on the one being drawn */
  pave(path: Path, more = false) {
    if (!more) this.near[0].fill(REACH);
    distance(path, ...this.cells, FINE, REACH, this.near[0]);
    this.paved[0] = PAVED;
    this.sendPath();
  }

  /** put the path aside, to draw another. `paved[1]` is the caller's to close */
  unpave() {
    this.swap();
    this.near[0].fill(REACH);
    this.paved[0] = 0;
    this.sendPath();
  }

  /** the one put aside comes back, and what was being drawn is left to close */
  swap() {
    this.near.reverse();
    this.paved.reverse();
    this.sendPath();
  }

  private get cells(): [number, number] {
    return [Math.ceil(this.plan.w / FINE), Math.ceil(this.plan.h / FINE)];
  }

  private sendPath() {
    const { gl } = this;
    const [nx, ny] = this.cells;
    const data = new Uint8Array(nx * ny * 2);
    const [a, b] = this.near;
    for (let k = 0; k < nx * ny; k++) {
      data[k * 2] = (a[k]! / REACH) * 255 + 0.5;
      data[k * 2 + 1] = (b[k]! / REACH) * 255 + 0.5;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.path!);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, ny, gl.RG, gl.UNSIGNED_BYTE, data);
  }

  /** the weeks of wear; the old past stays behind for a cross fade */
  remember(h: History) {
    const { gl } = this;
    if (this.tex.wear) {
      if (this.tex.wearB && this.tex.wearB !== this.tex.wear) gl.deleteTexture(this.tex.wearB);
      this.tex.wearB = this.tex.wear;
      delete this.tex.wear;
    }
    this.grid = [h.nx * FINE, h.ny * FINE];
    this.texture('wear', gl.CLAMP_TO_EDGE, gl.LINEAR, gl.TEXTURE_3D);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, h.nx, h.ny, h.weeks, 0, gl.RED, gl.UNSIGNED_BYTE, h.data);
    this.tex.wearB ??= this.tex.wear!;
  }

  // ---- every frame

  draw(week: number, time: number, crowd: Crowd | null, look: Look) {
    const { gl, view, night } = this;
    if (!view || !this.tex.wear) return;
    const leaves = look.leaves.map((v) => (!this.dressed.leafy ? 0 : !this.dressed.bare ? 1 : v));
    const stage: [number, number, number, number] = [view.x, view.y, view.w, view.h];
    const lit = (u: Record<string, WebGLUniformLocation>) => {
      if (u.uStage) gl.uniform4f(u.uStage, ...stage);
      if (u.uNight) gl.uniform1f(u.uNight, night);
      if (u.uWeek) gl.uniform1f(u.uWeek, week);
      if (u.uTime) gl.uniform1f(u.uTime, time);
      if (u.uLook) gl.uniform4f(u.uLook, look.year, look.snow, look.green, look.wet);
      if (u.uLeaves) gl.uniform1fv(u.uLeaves, leaves);
      if (u.uLamps) {
        const l = this.plan.lamps.slice(0, 24).flatMap((p) => [p.x + Math.cos(p.a) * 0.7, p.y + Math.sin(p.a) * 0.7, 1, 0]);
        gl.uniform4fv(u.uLamps, l);
        gl.uniform1i(u.uLampCount!, l.length / 4);
      }
    };

    this.parts.length = 0;
    const parts = crowd?.pose(this.parts, look.snow > 0.3) ?? 0;
    this.fill('bodies', this.parts);
    const px = view.w / view.pw;

    // shade
    this.target('cast');
    const q = Math.ceil(view.pw / Math.ceil(view.pw / (view.pw / view.w > 34 ? 2 : 1)));
    gl.viewport(0, 0, Math.ceil(view.pw / q), Math.ceil(view.ph / q));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    // two half shadows make three quarters of one
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    let u = this.use('shade');
    lit(u);
    this.bind(u, { uTex: ['leafShade'], uBare: ['boughShade'] });
    gl.colorMask(true, false, false, false);
    gl.bindVertexArray(this.shades);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.trees.length);
    gl.colorMask(false, true, false, false);
    u = this.use('cast');
    lit(u);
    gl.uniform1f(u.uPx!, px * q);
    for (const [vao, n] of [[this.posts, this.postParts], [this.bodies, parts]] as const) {
      if (!n) continue;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    gl.colorMask(true, true, true, true);

    // steps, while there is snow to take them
    if (look.snow > 0 && crowd) {
      const size = `${view.pw} ${view.ph}`;
      if (this.snowed !== size) {
        this.snowed = size;
        this.texture('prints', gl.CLAMP_TO_EDGE, gl.LINEAR);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, view.pw, view.ph);
      }
      this.target('prints');
      gl.viewport(0, 0, view.pw, view.ph);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.MAX);
      u = this.use('print');
      lit(u);
      gl.uniform1i(u.uNext!, crowd.printed % PRINTS);
      gl.uniform1i(u.uMost!, PRINTS);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.prints!);
      gl.bufferData(gl.ARRAY_BUFFER, crowd.prints, gl.DYNAMIC_DRAW);
      gl.bindVertexArray(this.prints);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PRINTS);
      gl.blendEquation(gl.FUNC_ADD);
    }

    // ground
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, view.pw, view.ph);
    gl.disable(gl.BLEND);
    u = this.use('ground');
    lit(u);
    const { lawn } = this.plan;
    gl.uniform4f(u.uLawn!, lawn.x, lawn.y, lawn.w, lawn.h);
    gl.uniform2f(u.uGrid!, ...this.grid);
    gl.uniform1f(u.uRadius!, this.plan.radius);
    gl.uniform1f(u.uTile!, TILE_METRES);
    gl.uniform1f(u.uMix!, this.mix);
    gl.uniform2f(u.uPaved!, ...this.paved);
    gl.uniform1f(u.uReach!, REACH);
    const trees = this.trees.slice(0, 16);
    gl.uniform4fv(u.uTrees!, trees.flatMap((t) => {
      const kind = speciesOf(t);
      const late = Math.max(0, Math.min(1, (look.year - 0.68 - t.turn * 0.1) / 0.32)) * look.fallen;
      const m = atlas.trees[t.name];
      return [t.x + 0.4, t.y + 0.4, m.R * t.k * 1.15, SHED[kind] * late * this.litter];
    }));
    gl.uniform4fv(u.uTurn!, trees.flatMap((t) => [GOLD[speciesOf(t)], 0, 0, 0]));
    gl.uniform1i(u.uTreeCount!, trees.length);
    this.bind(u, {
      uShade: ['cast'], uGrass: ['grass'], uLitter: ['litter'], uNoise: ['noise'], uPath: ['path'], uPrints: ['prints'],
      uWear: ['wear', gl.TEXTURE_3D], uWearB: ['wearB', gl.TEXTURE_3D],
    });
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    u = this.use('body');
    lit(u);
    gl.uniform1f(u.uPx!, px);
    this.bind(u, { uShade: ['cast'] });
    // a lamp hangs over whoever walks under it
    for (const [vao, n] of [[this.bodies, parts], [this.posts, this.postParts]] as const) {
      if (!n) continue;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    u = this.use('tree');
    lit(u);
    gl.uniform2f(u.uSheet!, SHEET[0] / atlas.ppm, SHEET[1] / atlas.ppm);
    this.bind(u, { uAtlas: ['crownSheet'], uBare: ['boughSheet'], uNoise: ['noise'] });
    gl.bindVertexArray(this.crowns);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.trees.length);
    gl.bindVertexArray(null);
  }
}
