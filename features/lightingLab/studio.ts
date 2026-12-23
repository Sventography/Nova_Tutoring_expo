import * as THREE from "three";
import { unzlibSync } from "three/examples/jsm/libs/fflate.module.js";
import meshData from "./portraitMesh.json";
import { type Position, type Setup } from "./model";

// Keep the original Blender coordinates in signed 16-bit form on the GPU.
// See scripts/export-lighting-model.py for the packed vertex and triangle layout.
const COORDINATE_UNIT = 1 / 8192;
function unpack(text: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes = new Uint8Array(Math.floor(text.length * 3 / 4));
  let offset = 0, bits = 0, value = 0;
  for (let i = 0; i < text.length && text[i] !== "="; i++) {
    value = (value << 6) | alphabet.indexOf(text[i]);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[offset++] = value >> bits;
    }
  }
  const data = unzlibSync(bytes.subarray(0, offset));
  return new DataView(data.buffer, data.byteOffset, data.byteLength);
}

function geometry(source: { vertices: string; indices: string }) {
  const points = unpack(source.vertices);
  const faces = unpack(source.indices);
  const count = points.byteLength / 9;
  if (!Number.isInteger(count) || !count || count > 65535 || !faces.byteLength || faces.byteLength % 6) {
    throw new Error("Invalid portrait mesh data");
  }
  const positions = new Int16Array(count * 3);
  const colors = new Uint16Array(count * 3);
  const indices = new Uint16Array(faces.byteLength / 2);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      positions[3 * i + c] = points.getInt16(9 * i + c * 2, true);
      colors[3 * i + c] = Math.round((points.getUint8(9 * i + 6 + c) / 255) ** 2.2 * 65535);
    }
  }
  let previous = 0;
  for (let i = 0; i < indices.length; i++) {
    previous += faces.getInt16(2 * i, true);
    if (previous < 0 || previous >= count) throw new Error("Invalid portrait triangle");
    indices[i] = previous;
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  mesh.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
  mesh.setIndex(new THREE.BufferAttribute(indices, 1));
  // Accumulate normals in floating point before quantizing for WebGL.
  mesh.computeVertexNormals();
  const normals = mesh.getAttribute("normal").array;
  const packed = Int16Array.from(normals, n => Math.round(n * 32767));
  mesh.setAttribute("normal", new THREE.BufferAttribute(packed, 3, true));
  return mesh;
}

export function createStudio(shadowResolution: 384 | 512 = 512) {
  const root = new THREE.Group();
  const finishes = { skin: 0.54, hair: 0.4, glass: 0.2, gold: 0.24 };
  const meshes = Object.entries(meshData).map(([name, data]) => {
    const material = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide, vertexColors: true,
      roughness: finishes[name as keyof typeof finishes], metalness: name === "gold" ? 0.5 : 0,
    });
    const mesh = new THREE.Mesh(geometry(data), material);
    mesh.scale.setScalar(COORDINATE_UNIT);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });
  const key = new THREE.DirectionalLight(0xffe9d4);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowResolution, shadowResolution);
  // Fill, reflector, softness and intensity adjustments don't move casters.
  key.shadow.autoUpdate = false;
  let previousKey: Setup | undefined;
  key.shadow.camera = new THREE.OrthographicCamera(-2.5, 2.5, 2.5, -2.5, 0.1, 12);
  key.shadow.normalBias = 0.016;
  key.shadow.bias = -0.0005;
  const fill = new THREE.DirectionalLight(0xecf2ff, 0);
  const reflector = new THREE.DirectionalLight(0xfff3df, 0);
  const rim = new THREE.DirectionalLight(0xa9e5ff, 0);
  const hair = new THREE.DirectionalLight(0xffd6b4, 2.6);
  hair.position.set(-3, 2.91, -2);
  const separation = new THREE.DirectionalLight(0x6bd6ff, 2);
  separation.position.set(3.31, 1.51, -2.11);
  const bounce = new THREE.HemisphereLight(0xfff7ff, 0xffb891, 0.72);
  root.add(key, fill, reflector, rim, hair, separation, bounce);

  // X points to camera right, Z to the camera. Elevation never changes radius.
  function aim(light: THREE.DirectionalLight, p: Position, degrees: number, power: number, back = false) {
    const phi = degrees * Math.PI / 180;
    const theta = Math.atan2(p.x, p.depth);
    light.position.set(
      Math.cos(phi) * Math.sin(theta),
      Math.sin(phi),
      Math.cos(phi) * Math.cos(theta) * (back ? -1 : 1),
    ).multiplyScalar(4.65);
    light.intensity = power / (0.44 + p.x ** 2 + p.depth ** 2);
  }

  function update(s: Setup) {
    aim(key, s.key, s.height, 6.2 * s.brightness / 100);
    if (!previousKey || s.key.x !== previousKey.key.x || s.key.depth !== previousKey.key.depth ||
        s.height !== previousKey.height) key.shadow.needsUpdate = true;
    previousKey = s;
    key.shadow.radius = (1.3 + s.softness * 0.085) * shadowResolution / 512;
    key.shadow.intensity = 0.96 - s.softness * 0.002;
    bounce.intensity = 0.72 + key.intensity * s.softness * 0.001;
    if (s.fill) aim(fill, s.fill, 5, 1.85);
    else fill.intensity = 0;
    if (s.back) aim(rim, s.back, 15, 2.5, true);
    else rim.intensity = 0;
    reflector.position.set(s.key.x > 0 ? -1 : 1, -0.15, 0.42);
    reflector.intensity = s.reflector ? key.intensity * 0.24 : 0;
    for (const mesh of meshes) {
      if (mesh.name === "glass") mesh.material.roughness = 0.2 + s.softness * 0.0008;
    }
  }

  function dispose() {
    key.shadow.dispose();
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  return { root, meshes, key, fill, reflector, rim, update, dispose };
}

export function portraitCamera() {
  const camera = new THREE.OrthographicCamera(-2.166, 2.166, 2.166, -2.166, 0.1, 20);
  camera.position.set(0, -0.226, 10);
  return Object.assign(camera, { manual: true });
}
