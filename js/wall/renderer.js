/* WebGL2 renderer for the wall. It owns the context, the textures and the
   canvas size, and draws one frame from a plain state object. It knows nothing
   about scrolling or the story: see ../story.js for that. */

import { VERTEX, FRAGMENT } from './shader.js';

const TEXTURES = {
  tRender: { file: 'crepi-couleur.webp', mips: true },
  tRenderRelief: { file: 'crepi-relief.jpg', mips: true },
  tBrick: { file: 'brique-couleur.webp', mips: true },
  tBrickRelief: { file: 'brique-relief.jpg', mips: true },
  tBrickId: { file: 'brique-ids.png', nearest: true },
  /* the fracture map is not tiled: it covers the area around the breach */
  tShard: { file: 'fissure-ids.png', nearest: true, clamp: true },
  tEdge: { file: 'fissure-bords.jpg', clamp: true },
  tField: { file: 'fissure-champ.png', clamp: true },
};

const MAX_PIXELS = 2_300_000;
const MAX_DPR = 1.5;

function seededNoise(size) {
  /* Small deterministic PRNG (mulberry32): the wall must look the same on
     every visit, since the copy is laid out against its shapes. */
  let a = 0x23b7e1;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.floor(next() * 256);
  return data;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Texture introuvable : ${url}`));
    image.src = url;
  });
}

export class WallRenderer {
  static supported() {
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      return Boolean(probe);
    } catch (error) {
      return false;
    }
  }

  constructor(canvas, { textureBase, photoUrl }) {
    this.canvas = canvas;
    this.textureBase = textureBase;
    this.photoUrl = photoUrl;
    this.scale = 1;
    this.photoAspect = 16 / 9;
    this.gl = canvas.getContext('webgl2', {
      alpha: false, antialias: false, depth: false, stencil: false,
      powerPreference: 'high-performance', preserveDrawingBuffer: false,
    });
    if (!this.gl) throw new Error('WebGL2 indisponible');
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.lost = true; });
  }

  async load() {
    const gl = this.gl;
    this.program = this.#link(VERTEX, FRAGMENT);
    gl.useProgram(this.program);

    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const location = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = {};
    const count = gl.getProgramParameter(this.program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i += 1) {
      const info = gl.getActiveUniform(this.program, i);
      this.uniforms[info.name] = gl.getUniformLocation(this.program, info.name);
    }

    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);

    let unit = 0;
    const bind = (name, texture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(this.uniforms[name], unit);
      unit += 1;
    };

    const noise = gl.createTexture();
    bind('tNoise', noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, seededNoise(256));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const names = Object.keys(TEXTURES);
    const images = await Promise.all([
      ...names.map((name) => loadImage(this.textureBase + TEXTURES[name].file)),
      loadImage(this.photoUrl),
    ]);
    const photo = images.pop();
    this.photoAspect = photo.naturalWidth / photo.naturalHeight;

    names.forEach((name, index) => {
      const spec = TEXTURES[name];
      const texture = gl.createTexture();
      bind(name, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, images[index]);
      if (spec.nearest) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      } else if (spec.mips) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      if (spec.clamp) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
    });

    const photoTexture = gl.createTexture();
    bind('tPhoto', photoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.resize();
  }

  /* Returns true when the backing store changed. */
  resize() {
    const { canvas } = this;
    const cssWidth = canvas.clientWidth || window.innerWidth;
    const cssHeight = canvas.clientHeight || window.innerHeight;
    let ratio = Math.min(window.devicePixelRatio || 1, MAX_DPR) * this.scale;
    const pixels = cssWidth * cssHeight * ratio * ratio;
    if (pixels > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / pixels);
    const width = Math.max(2, Math.round(cssWidth * ratio));
    const height = Math.max(2, Math.round(cssHeight * ratio));
    if (canvas.width === width && canvas.height === height) return false;
    canvas.width = width;
    canvas.height = height;
    this.gl.viewport(0, 0, width, height);
    return true;
  }

  /* Lowers the internal resolution when frames are slow. */
  degrade() {
    if (this.scale <= 0.5) return false;
    this.scale = Math.max(0.5, this.scale * 0.8);
    return this.resize();
  }

  get aspect() { return this.canvas.width / this.canvas.height; }

  render(state) {
    if (this.lost) return;
    const { gl, uniforms: u } = this;
    gl.uniform2f(u.uRes, this.canvas.width, this.canvas.height);
    gl.uniform3f(u.uCam, state.cam[0], state.cam[1], state.cam[2]);
    gl.uniform1f(u.uTan, state.tan);
    gl.uniform2f(u.uBreach, state.breach[0], state.breach[1]);
    gl.uniform1f(u.uCrack, state.crack);
    gl.uniform1f(u.uCrackTop, state.crackTop);
    gl.uniform1f(u.uPlaster, state.plaster);
    gl.uniform1f(u.uBrick, state.brick);
    gl.uniform3fv(u.uSun, state.sun);
    gl.uniform3fv(u.uSunColor, state.sunColor);
    gl.uniform3fv(u.uAmbient, state.ambient);
    gl.uniform3fv(u.uLamp, state.lamp);
    gl.uniform3fv(u.uLampColor, state.lampColor);
    gl.uniform3fv(u.uTint, state.tint);
    gl.uniform1f(u.uGlow, state.glow);
    gl.uniform4f(u.uPhoto, state.photo[0], state.photo[1], state.photo[2], this.photoAspect);
    gl.uniform1f(u.uPhotoZ, state.photoZ);
    gl.uniform1f(u.uPhotoBlur, state.photoBlur);
    gl.uniform1f(u.uWallBlur, state.wallBlur);
    gl.uniform1f(u.uVignette, state.vignette);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #link(vertexSource, fragmentSource) {
    const gl = this.gl;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader : ${gl.getShaderInfoLog(shader)}`);
      }
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Programme : ${gl.getProgramInfoLog(program)}`);
    }
    return program;
  }
}
