// The repo tiles: camera-facing quads textured from the thumbnail sheets, one draw call per sheet.
// Per-tile state: 0 normal, 1 dimmed, 2 hovered/selected (bigger, accent frame), 3 related (accent frame).
import * as THREE from 'three';

const ASPECT = 9 / 16;

const vertex = /* glsl */`
  attribute vec3 iPos; attribute float iSize; attribute vec2 iCell; attribute vec3 iColor; attribute float iState;
  uniform vec2 uGrid; uniform float uNear; uniform float uFar; uniform float uPx;
  varying vec2 vUv; varying vec2 vLocal; varying vec3 vColor; varying float vState; varying float vFog; varying float vPx;
  void main() {
    float s = iSize * (iState > 1.5 && iState < 2.5 ? 1.45 : 1.0);
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    mv.xy += position.xy * vec2(s, s * ${ASPECT.toFixed(4)});
    gl_Position = projectionMatrix * mv;
    if (iState > 1.5 && iState < 2.5) gl_Position.z = -0.999 * gl_Position.w;   // the focused tile is never hidden
    vLocal = uv;
    vUv = vec2((iCell.x + uv.x) / uGrid.x, 1.0 - (iCell.y + 1.0 - uv.y) / uGrid.y);
    vColor = iColor; vState = iState;
    vFog = smoothstep(uNear, uFar, -mv.z);
    vPx = s * uPx / max(-mv.z, 1.0);       // tile width in screen px: keeps the frame ~2 px at any distance
  }`;

const fragment = /* glsl */`
  uniform sampler2D map; uniform vec3 uBg; uniform vec3 uAccent;
  varying vec2 vUv; varying vec2 vLocal; varying vec3 vColor; varying float vState; varying float vFog; varying float vPx;
  void main() {
    vec3 col = texture2D(map, vUv).rgb;
    float fx = clamp(2.0 / vPx, 0.012, 0.12), fy = fx / ${ASPECT.toFixed(4)};
    bool edge = vLocal.x < fx || vLocal.x > 1.0 - fx || vLocal.y < fy || vLocal.y > 1.0 - fy;
    vec3 frame = vState > 1.5 ? uAccent : vColor;
    if (edge) col = frame;
    if (vState > 0.5 && vState < 1.5) col = mix(col, uBg, 0.86);
    col = mix(col, uBg, vFog * (vState > 1.5 ? 0.15 : 0.7));
    gl_FragColor = vec4(col, 1.0);
  }`;

const raw = (hex) => { const c = new THREE.Color(); c.setHex(parseInt(hex.slice(1), 16), THREE.NoColorSpace); return c; };

export function createNodes(data, colors, { bg, accent }, { small = false, onLoad = () => {} } = {}) {
  const { grid, sheets, count } = data.meta;
  const per = grid * grid;
  const { pos, size, c } = data.repos;
  const group = new THREE.Group();
  const states = [];
  const loader = new THREE.TextureLoader();
  const uniforms = {
    uNear: { value: 600 }, uFar: { value: 3600 }, uPx: { value: 1000 },
    uBg: { value: raw(bg) }, uAccent: { value: raw(accent) },
  };
  const ready = sheets.map((file, s) => new Promise((resolve) => {
    const n = Math.min(per, count - s * per);
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const iPos = new Float32Array(n * 3), iSize = new Float32Array(n), iCell = new Float32Array(n * 2), iColor = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) {
      const i = s * per + j;
      iPos.set(pos.slice(i * 3, i * 3 + 3), j * 3);
      iSize[j] = size[i];
      iCell[j * 2] = j % grid; iCell[j * 2 + 1] = Math.floor(j / grid);
      const col = raw(colors[c[i]] ?? colors[-1]);
      iColor.set([col.r, col.g, col.b], j * 3);
    }
    const state = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    state.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(iPos, 3));
    geo.setAttribute('iSize', new THREE.InstancedBufferAttribute(iSize, 1));
    geo.setAttribute('iCell', new THREE.InstancedBufferAttribute(iCell, 2));
    geo.setAttribute('iColor', new THREE.InstancedBufferAttribute(iColor, 3));
    geo.setAttribute('iState', state);
    geo.instanceCount = n;
    states[s] = state;
    const url = small ? file.replace('.jpg', '-sm.jpg') : file;      // phones: half-size sheets (¼ the GPU memory)
    const build = (tex) => {
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 4;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      const mat = new THREE.ShaderMaterial({
        vertexShader: vertex, fragmentShader: fragment,
        uniforms: { ...uniforms, map: { value: tex }, uGrid: { value: new THREE.Vector2(grid, Math.ceil(n / grid)) } },
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      group.add(mesh);
      onLoad();
      resolve();
    };
    // a sheet that fails to load still draws its tiles (flat grey + frame) so what is clickable stays visible
    const fallback = () => {
      const flat = new THREE.DataTexture(new Uint8Array([42, 42, 46, 255]), 1, 1);
      flat.needsUpdate = true;
      build(flat);
    };
    loader.load(url, build, undefined, fallback);
  }));

  function setStates(values) {          // values: Float32Array(count)
    states.forEach((attr, s) => {
      if (!attr) return;
      attr.array.set(values.subarray(s * per, s * per + attr.count));
      attr.needsUpdate = true;
    });
  }

  return { group, ready: Promise.all(ready), uniforms, setStates };
}
