// Turntable models only. The supplied artwork doubles as a cutting template.
// Working units are relative to an artwork height or width of two.
const tau = 2 * Math.PI;

function distance(seed, width) {
  // Two chamfer passes. The padded, empty margin is wider than every bevel.
  const d = Float32Array.from(seed, x => x ? 0 : 4096);
  for (const step of [1, -1]) {
    const offset = step * width;
    for (let i = step > 0 ? width + 1 : d.length - width - 2;
         i > width && i < d.length - width - 1; i += step) {
      d[i] = Math.min(d[i], d[i - step] + 1, d[i - offset] + 1,
        d[i - offset + 1] + Math.SQRT2, d[i - offset - 1] + Math.SQRT2);
    }
  }
  return d;
}

function smooth(values, width, radius, passes) {
  let field = values;
  for (let pass = 0; pass < passes; pass++) {
    for (const step of [1, width]) {
      const next = field.slice();
      const span = radius * step;
      for (let i = span; i < field.length - span; i++) {
        let sum = 0;
        for (let j = i - span; j <= i + span; j += step) sum += field[j];
        next[i] = sum / (2 * radius + 1);
      }
      field = next;
    }
  }
  return field;
}

// Trace the outer trim and optionally generate a matching UV-mapped cloth mesh.
// The canvas is only read to sample coverage. Print color uses the original map.
function pattern(T, texture, margin, fabric = false) {
  const image = texture.image;
  const factor = 196 / Math.max(image.width, image.height);
  const w = Math.round(image.width * factor), h = Math.round(image.height * factor);
  const pad = 24, width = w + pad * 2, height = h + pad * 2, unit = 2 / 196;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, pad, pad, w, h);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const seed = new Uint8Array(width * height);
  for (let i = 0; i < seed.length; i++) seed[i] = rgba[4 * i + 3] >= 108 ? 1 : 0;
  const cut = smooth(distance(seed, width), width, fabric ? 4 : 1, 2);
  const inside = Float32Array.from(cut, d => margin / unit - d);
  let fill;
  if (fabric) {
    const raw = distance(inside.map(d => d <= 0 ? 1 : 0), width);
    // Soften the medial ridges without losing the silhouette at the seam.
    const broad = smooth(raw, width, 5, 3);
    fill = raw.map((d, i) => (Math.min(d * 1.3, broad[i])) * unit);
  }

  const links = new Map(), point = new Map();
  const positions = [], uv = [], faces = [], vertices = new Map();
  function coordinate(id) {
    return [id % width, Math.floor(id / width)];
  }
  function vertex(key, i, j = i) {
    if (vertices.has(key)) return vertices.get(key);
    const [ax, ay] = coordinate(i), [bx, by] = coordinate(j);
    const t = i === j ? 0 : inside[i] / (inside[i] - inside[j]);
    const px = ax + (bx - ax) * t + .5, py = ay + (by - ay) * t + .5;
    const x = (px - width / 2) * unit, y = (height / 2 - py) * unit;
    const index = positions.length / 3;
    vertices.set(key, index);
    if (i !== j) point.set(index, new T.Vector2(x, y));
    let z = 0;
    if (fabric && i === j) {
      const d = fill[i];
      const crease = .006 * Math.sin(x * 65 + y * 11) * Math.sin(y * 49 - x * 23);
      z = Math.sqrt(1 - Math.exp(-d * 7.8)) *
        (.185 + .044 * Math.max(0, 1 - y * y) + crease * Math.exp(-d * 6));
    }
    positions.push(x, y, z);
    uv.push((px - pad) / w, 1 - (py - pad) / h);
    return index;
  }
  function triangle(a, b, c) {
    const poly = [], cuts = [];
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      if (fabric && inside[i] > 0) poly.push(vertex(i, i));
      if ((inside[i] > 0) === (inside[j] > 0)) continue;
      const key = (Math.min(i, j) + 1) * inside.length + Math.max(i, j);
      const edge = vertex(key, i, j);
      poly.push(edge);
      cuts.push(edge);
    }
    if (cuts.length === 2) {
      for (let k = 0; k < 2; k++) {
        if (!links.has(cuts[k])) links.set(cuts[k], []);
        links.get(cuts[k]).push(cuts[1 - k]);
      }
    }
    if (fabric) for (let l = 2; l < poly.length; l++) faces.push(poly[0], poly[l - 1], poly[l]);
  }
  for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) {
    const i = y * width + x;
    triangle(i, i + width, i + width + 1);
    triangle(i, i + width + 1, i + 1);
  }
  const loops = [];
  while (links.size) {
    let id = links.keys().next().value;
    const path = [];
    while (links.has(id)) {
      const p = point.get(id);
      if (!path.length || p.distanceTo(path[path.length - 1]) > .008) path.push(p);
      const next = links.get(id);
      links.delete(id);
      id = next.find(index => links.has(index));
    }
    if (path.length > 8) loops.push(path);
  }
  const area = p => Math.abs(T.ShapeUtils.area(p));
  loops.sort((a, b) => area(b) - area(a));
  if (!loops.length) throw new Error('Artwork requires a visible silhouette');
  return { loops, positions, uv, faces, w: w * unit, h: h * unit };
}

function pillow(T, add, texture) {
  const { loops, positions, uv, faces } = pattern(T, texture, .089, true);
  const cover = new T.BufferGeometry();
  cover.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  cover.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  cover.setIndex(faces);
  cover.computeVertexNormals();
  const textile = new T.MeshPhysicalMaterial({
    color: 0xfff4db, roughness: .92, sheen: .35, sheenColor: 0xffeace,
  });
  const printed = textile.clone();
  printed.map = texture;
  printed.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      vec4 ink = texture2D(map, vMapUv);
      diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb * .68, ink.a);
      float weave = sin(vMapUv.x * 756.) * sin(vMapUv.y * 1120.);
      diffuseColor.rgb *= 1.0 + 0.034 * weave;
    `);
  };
  add(cover, printed);
  add(cover, textile).scale.z = -1;
  // The closed welt follows the actual silhouette, including bows and ears.
  const welt = new T.CatmullRomCurve3(loops[0].map(p => new T.Vector3(p.x, p.y, 0)), true);
  add(new T.TubeGeometry(welt, 560, .013, 8, true),
    new T.MeshStandardMaterial({ color: 0xe7cda7, roughness: .89 }));
}

export function charms(T, sku, color, kit) {
  const group = new T.Group();
  group.name = sku;
  function add(shape, surface, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(shape, surface);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const lunis = sku.endsWith('lunis');
  const art = lunis ? kit.lunis : kit.nova;
  if (sku === 'pillow_nova' || sku === 'pillow_lunis') {
    pillow(T, add, art);
    return group;
  }

  const metal = (tint, roughness) => new T.MeshStandardMaterial({
    color: tint, metalness: .93, roughness, envMapIntensity: 1.2,
  });
  const silver = metal(0xd2dce5, .21);
  const gunmetal = metal(0x596378, .29);
  const enamel = (tint, coat = .75) => new T.MeshPhysicalMaterial({
    color: tint, roughness: .43, clearcoat: coat, clearcoatRoughness: .18,
  });
  function bevel(path, depth, r, material, z = 0) {
    const shell = new T.ExtrudeGeometry(path, {
      depth: depth - r * 2, bevelEnabled: true, bevelSegments: 3,
      bevelSize: r, bevelThickness: r, curveSegments: 84,
    });
    shell.translate(0, 0, z - depth / 2 + r);
    return add(shell, material);
  }
  function face(texture, w, h, z) {
    const material = new T.MeshStandardMaterial({
      map: texture, alphaTest: .4, roughness: .48, metalness: .02,
    });
    // Retain highlights in the character prints under the shared studio key.
    if (texture !== kit.logo) material.color.multiplyScalar(.77);
    add(new T.PlaneGeometry(w, h), material, 0, 0, z);
  }
  function ring(x, y, z, radius, wire, material = silver) {
    return add(new T.TorusGeometry(radius, wire, 12, 84), material, x, y, z);
  }

  let hookX = 0, hookY = 1;
  if (sku === 'keychain_nova') {
    // Original black medallion. A rolled metal rim surrounds the enamel face.
    const disk = new T.Shape();
    disk.absarc(0, 0, .978, 0, tau, false);
    bevel(disk, .139, .022, gunmetal);
    for (const side of [-1, 1]) {
      const onyx = add(new T.CircleGeometry(.973, 112), enamel(0x060d18), 0, 0, side * .071);
      if (side < 0) onyx.rotation.y = Math.PI;
      ring(0, 0, side * .072, .962, .011, gunmetal);
    }
    face(kit.logo, 1.82, 1.82, .075);
  } else {
    const logo = sku === 'keychain_logo';
    const ink = logo ? kit.logo : art;
    const { loops, w, h } = pattern(T, ink, logo ? .073 : .057);
    const outline = new T.Shape(loops[0]);
    if (logo) {
      for (const loop of loops.slice(1)) {
        if (Math.abs(T.ShapeUtils.area(loop)) > .004) outline.holes.push(new T.Path(loop));
      }
    }
    bevel(outline, .122, .014, silver);
    if (logo) {
      face(kit.logo, w, h, .063);
    } else {
      const porcelain = enamel(0xe4ded5, .23);
      bevel(outline, .022, .004, porcelain, .064);
      bevel(outline, .017, .003, porcelain, -.064);
      face(ink, w, h, .077);
    }
    // Lunis's wand displaces the center of the artwork. Hang the eyelet
    // between his ears rather than letting a link overlap the right ear.
    const score = p => p.y - Math.abs(p.x + (lunis ? .054 : 0)) * (logo ? 1 : 3);
    const anchor = loops[0].reduce((a, p) => score(p) > score(a) ? p : a);
    hookX = anchor.x;
    hookY = anchor.y;
  }

  // Anchored eyelet, short cable chain and a double split ring. Alternating
  // link planes keep the chain mechanically connected through a full turn.
  ring(hookX, hookY + .037, 0, .071, .024, silver);
  let y = hookY + .169;
  for (let link = 0; link < 5; link++) {
    const loop = ring(hookX, y, 0, .061, .017);
    loop.scale.y = 1.65;
    loop.rotation.y = link % 2 ? -.37 : 1.17;
    y += .160;
  }
  const splitY = y + .337;
  for (const side of [-1, 1]) {
    const band = ring(hookX, splitY, side * .023, .44, .024);
    band.rotation.x = side * .006;
  }
  return group;
}
