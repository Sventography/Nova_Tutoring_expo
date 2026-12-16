import * as T from 'three';
import { RoomEnvironment } from './RoomEnvironment.js';
import { accessories } from './accessories.js';
import { garments } from './garments.js';
import { charms } from './charms.js';
import { bunnyToys } from './bunny-toys.js';
import { novaToys } from './nova-toys.js';

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(480, 480);
const studio = new T.Scene();
studio.background = new T.Color(0xf1f5f9);
const pmrem = new T.PMREMGenerator(renderer);
const room = new RoomEnvironment();
studio.environment = pmrem.fromScene(room, .04).texture;
studio.environmentIntensity = .5;
room.dispose();
pmrem.dispose();
const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 80);
camera.position.set(0, .9, 10);
camera.lookAt(0, 0, 0);
studio.add(new T.HemisphereLight(0xffffff, 0xe0e9f5, 1.05));
for (const [x,y,z,level,colour] of [[-4,6,5,2.1,0xfffaf4],[3,1,4,.65,0xe2f2ff],[2,5,-4,1.4,0xeafaff]]) {
  const light = new T.DirectionalLight(colour, level);
  light.position.set(x, y, z);
  studio.add(light);
}
function sheet(w, h) {
  const elem = document.createElement('canvas');
  elem.width = w;
  elem.height = h;
  return elem.getContext('2d');
}
function map(image) {
  const tex = new T.CanvasTexture(image);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
// Vector version of the rounded Nova Tutoring comet. The outer arc is open.
function emblem(text) {
  const c = sheet(600,600);
  c.fillStyle = c.strokeStyle = '#00d6d6';
  if (text) { c.translate(87,0); c.scale(.71,.71); }
  c.lineJoin = 'round';
  c.lineWidth = 32;
  c.beginPath();
  c.arc(300,300,262, 2.68, 2.17+Math.PI*2);
  c.stroke();
  c.fill(new Path2D('M50 423 Q100 390 243 282 Q257 278 256 295 Q131 378 65 438 Z M82 464 Q153 390 251 326 Q269 324 263 339 Q169 421 115 496 Q109 503 104 495 L82 472Z M135 517 Q193 433 236 391 Q253 382 251 402 Q202 478 180 519 L155 530Z'));
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, r = i % 2 ? 63 : 146;
    c.lineTo(368 + r*Math.sin(a), 280 - r*Math.cos(a));
  }
  c.closePath();
  c.lineWidth = 25;
  c.stroke();
  c.fill();
  if (text) {
    c.resetTransform();
    c.font = 'bold 171px sans-serif';
    c.textAlign = 'center';
    c.fillText('NOVA',300,568,578);
  }
  return map(c.canvas);
}
const kit = { logo: emblem(false), print: emblem(true) };

async function printArt(name, pillow) {
  const image = new Image();
  image.src = pillow ? '/pillow_' + name + '_product.png' : '/' + name + '.webp';
  await image.decode();
  const c = sheet(image.width,image.height);
  if (pillow) {
    // Cut line around the actual catalog print so the existing pillow keeps
    // its original illustration independently of the new charms.
    const cuts = {
      nova: 'M305 209 Q287 140 334 90 L338 122 Q415 93 504 100 L508 54 Q564 52 590 117 Q638 109 623 198 C626 259 785 287 709 405 Q693 438 661 442 L666 481 L594 487 L642 645 L688 670 Q725 641 696 544 L687 528 Q732 505 781 530 L738 584 L719 576 Q769 707 660 705 L596 736 L650 837 L582 914 L539 864 L566 941 Q536 990 462 944 L443 763 L385 701 L387 660 L340 655 L406 564 L427 466 Q189 508 305 209 Z',
      lunis: 'M385 316 Q243 172 289 58 C344 -17 482 88 471 276 L558 277 C595 133 737 39 754 135 Q781 250 671 329 Q786 554 612 620 L602 651 Q767 788 661 817 L651 922 Q636 997 510 937 Q375 995 347 898 L303 856 L292 797 L338 728 L415 637 Q313 598 288 495 Q300 377 385 316 Z',
    };
    c.clip(new Path2D(cuts[name]));
  }
  c.drawImage(image,0,0);
  return map(c.canvas);
}
window.build = async ({base, color, sku, quick}) => {
  const pivot = new T.Group();
  const type = base.startsWith('keychain_') ? sku : base;
  const pillow = type.startsWith('pillow_');
  if (pillow || type === 'keychain_nova_charm' || type === 'keychain_lunis') {
    const key = type.endsWith('lunis') ? 'lunis' : 'nova';
    kit[key] = await printArt(key, pillow);
  }
  const factory = type.startsWith('plushie_') ?
    (type.startsWith('plushie_bunny_') || type === 'plushie_star' ? bunnyToys : novaToys) :
    pillow || type.startsWith('keychain_') ? charms :
    ['hoodie_nova','tee_nova_glow','sweat_bottoms','pajamas','pajama_bottoms'].includes(type)
      ? garments : accessories;
  const fabric = type === "tee_nova_glow" || type === "hoodie_nova";
  const item = factory(T, type, fabric && sku.endsWith("_sport_grey") ? "#93999f" : color, kit);
  // White textile has a softer exposure than the dark apparel.
  if (pillow) item.traverse(part => {
    if (part.isMesh) part.material.color.multiplyScalar(.68);
  });
  const bounds = new T.Box3().setFromObject(item, true);
  if (bounds.isEmpty()) throw new Error('Missing product: ' + sku);
  item.position.sub(bounds.getCenter(new T.Vector3()));
  pivot.add(item);
  pivot.updateMatrixWorld(true);
  let radius = 0;
  const p = new T.Vector3();
  item.traverse(node => {
    if (!node.isMesh) return;
    const pos = node.geometry.attributes.position;
    for (let i=0; i<pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      const r = Math.hypot(p.x, p.z);
      radius = Math.max(radius,r,Math.abs(p.y) + r * .09);
    }
  });
  pivot.scale.setScalar(.94 / radius);
  studio.add(pivot);
  const out = sheet(1920, quick ? 320 : 1920);
  out.imageSmoothingQuality = 'high';
  let poster, back;
  for (let i=0; i < (quick ? 6 : 36); i++) {
    pivot.rotation.y = i * Math.PI * (quick ? 1/3 : 1/18);
    renderer.render(studio, camera);
    // Keep standalone tee artwork lightweight for the two-view gallery.
    if (i === 18 && type === 'tee_nova_glow') back = renderer.domElement.toDataURL('image/jpeg', .94);
    if (!i) poster = renderer.domElement.toDataURL('image/jpeg', .94);
    out.drawImage(renderer.domElement, i%6*320, Math.floor(i/6)*320, 320,320);
  }
  studio.remove(pivot);
  item.traverse(n => {
    if (!n.isMesh) return;
    n.geometry.dispose();
    for (const mat of [n.material].flat()) {
      for (const value of Object.values(mat)) if (value?.isTexture && ![kit.logo,kit.print].includes(value)) value.dispose();
      mat.dispose();
    }
  });
  const atlas = out.canvas.toDataURL('image/jpeg', .86);
  out.canvas.width = 0;
  return {poster, atlas, back};
};
