// Renderer, camera, orbit controls, topic links, cluster labels, screen-space picking and camera flights.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createNodes } from './nodes.js';
import { el } from './util.js';

const FOV = 50;
const HOME = new THREE.Vector3(0, 320, 1950);

export function createScene(canvas, data, colors, theme, handlers) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2));
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); handlers.onLost?.(); });
  renderer.setClearColor(theme.bg);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 5, 12000);
  // portrait screens see less horizontally: start farther back so the whole map fits
  const home = () => HOME.clone().multiplyScalar(Math.max(1, Math.sqrt(1.3 * canvas.clientHeight / Math.max(1, canvas.clientWidth))));
  camera.position.copy(home());
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, autoRotate: true, autoRotateSpeed: 0.35,
    minDistance: 60, maxDistance: 5200, zoomSpeed: 0.9, rotateSpeed: 0.6 });

  const n = data.meta.count;
  const P = data.repos.pos;
  const at = (i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  const nodes = createNodes(data, colors, theme, { small: phone, onLoad: () => { dirty = true; } });
  let dirty = true;
  scene.add(nodes.group);

  // topic links: one faint line per shared-topic edge, tinted by cluster when both ends share one
  const E = data.edges, C = data.repos.c;
  const linePos = new Float32Array(E.length * 3), lineCol = new Float32Array(E.length * 3);
  const tint = (hex) => new THREE.Color(hex);
  for (let k = 0; k < E.length; k += 2) {
    const a = E[k], b = E[k + 1];
    linePos.set(P.slice(a * 3, a * 3 + 3), k * 3);
    linePos.set(P.slice(b * 3, b * 3 + 3), k * 3 + 3);
    const col = tint(C[a] === C[b] && C[a] >= 0 ? colors[C[a]] : colors[-1]);
    lineCol.set([col.r, col.g, col.b, col.r, col.g, col.b], k * 3);
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.11, depthWrite: false });
  scene.add(new THREE.LineSegments(lineGeo, lineMat));
  const hiGeo = new THREE.BufferGeometry();
  const hiMat = new THREE.LineBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.75, depthWrite: false });
  scene.add(new THREE.LineSegments(hiGeo, hiMat));

  function highlightEdges(i) {
    const pts = [];
    if (i != null) for (let k = 0; k < E.length; k += 2) {
      if (E[k] === i || E[k + 1] === i) pts.push(...P.slice(E[k] * 3, E[k] * 3 + 3), ...P.slice(E[k + 1] * 3, E[k + 1] * 3 + 3));
    }
    hiGeo.dispose();                         // free the previous selection's GPU buffer
    hiGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    lineMat.opacity = i == null ? 0.11 : 0.05;
    dirty = true;
  }

  // cluster labels (HTML, projected every frame)
  const layer = document.getElementById('labels');
  const labels = data.clusters.map((cl) => {
    const node = el('div', { className: 'label' }, [cl.label, el('span', { textContent: cl.n })]);
    node.style.color = cl.color;
    node.addEventListener('click', () => handlers.onCluster(cl.k));
    layer.append(node);
    return { node, at: new THREE.Vector3(...cl.center).add(new THREE.Vector3(0, 150, 0)) };
  });

  // camera flights: ease target + position toward a goal; any user drag cancels
  let flight = null;
  controls.addEventListener('start', () => { flight = null; controls.autoRotate = false; handlers.onInteract(); });
  function flyTo(target, distance) {
    const dir = camera.position.clone().sub(controls.target).normalize();
    flight = { target: target.clone(), position: target.clone().add(dir.multiplyScalar(distance)) };
    controls.autoRotate = false;
  }
  const flyHome = () => { flight = { target: new THREE.Vector3(), position: home() }; };

  // picking: nearest tile under the pointer, by projected footprint (project() honours the view offset)
  const view = new THREE.Vector3(), ndc = new THREE.Vector3();
  let width = 1, height = 1, shift = [0, 0];
  function pick(x, y) {
    let best = -1, bestZ = Infinity;
    const f = (height / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    for (let i = 0; i < n; i++) {
      view.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(camera.matrixWorldInverse);
      const z = -view.z;
      if (z < 1) continue;
      ndc.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).project(camera);
      const sx = (ndc.x + 1) / 2 * width, sy = (1 - ndc.y) / 2 * height;
      const hw = data.repos.size[i] * f / z / 2, hh = hw * 9 / 16;
      if (Math.abs(x - sx) <= hw && Math.abs(y - sy) <= hh && z < bestZ) { best = i; bestZ = z; }
    }
    return best;
  }

  // keep the focus point centred in the part of the screen the panel leaves free
  function setShift(x, y) {
    shift = [x, y];
    if (x || y) camera.setViewOffset(width, height, x, y, width, height); else camera.clearViewOffset();
    dirty = true;
  }

  function resize() {
    width = canvas.clientWidth; height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    setShift(...shift);
    camera.updateProjectionMatrix();
    nodes.uniforms.uPx.value = (height / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    dirty = true;
  }
  window.addEventListener('resize', resize);
  resize();

  const tmp = new THREE.Vector3();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (flight) {
      const k = 1 - Math.exp(-dt * 4.5);
      controls.target.lerp(flight.target, k);
      camera.position.lerp(flight.position, k);
      if (camera.position.distanceTo(flight.position) < 1) flight = null;
      dirty = true;
    }
    if (controls.update()) dirty = true;
    if (!dirty) { requestAnimationFrame(frame); return; }      // nothing moved: skip the draw (battery)
    dirty = false;
    const dist = camera.position.length();
    nodes.uniforms.uNear.value = dist * 0.55;
    nodes.uniforms.uFar.value = dist * 1.9;
    for (const lb of labels) {
      tmp.copy(lb.at).project(camera);
      const visible = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
      lb.node.style.display = visible ? '' : 'none';
      if (visible) lb.node.style.transform = `translate(${(tmp.x + 1) / 2 * width}px, ${(1 - tmp.y) / 2 * height}px) translate(-50%, -50%)`;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const setStates = (v) => { nodes.setStates(v); dirty = true; };
  return { ready: nodes.ready, setStates, highlightEdges, pick, flyTo, flyHome, setShift, at, camera };
}
