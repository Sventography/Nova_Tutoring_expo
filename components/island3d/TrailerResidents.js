// Procedural Nova and Lunis residents. Local +Z is forward and feet rest at y=0.
// Mesh construction is synchronous. Only immutable vertex/index data is cached,
// keyed by the injected Three implementation. No timers, lights, loaders or I/O.
const cache = new WeakMap();

function group(T, parent, x = 0, y = 0, z = 0) {
  const obj = new T.Group();
  obj.position.set(x, y, z);
  if (parent) parent.add(obj);
  return obj;
}

// Staging nodes never enter the live scene. A final indexed mesh contains all
// fixed parts sharing the same animated pivot, including per-vertex gradients.
function part(T, parent, geometry, color) {
  const obj = group(T, parent);
  obj.geometry = geometry;
  obj.tint = color ? new T.Color(color) : null;
  return obj;
}
function collect(T, pivots) {
  const keys = new Map(Object.entries(pivots).map(([name, obj]) => [obj, name]));
  pivots.root.updateMatrixWorld(true);
  const layers = [];
  const basis = new T.Matrix4(),
    matrix = new T.Matrix4(),
    normal = new T.Matrix3(),
    temp = new T.Vector3();
  for (const [node, name] of keys) {
    const parts = [];
    let n = 0,
      count = 0;
    function gather(obj) {
      if (keys.has(obj) && obj !== node) return;
      if (obj.geometry) {
        const { geometry: g } = obj;
        n += g.attributes.position.count;
        count += g.index ? g.index.count : g.attributes.position.count;
        parts.push(obj);
      }
      for (let j = 0; j < obj.children.length; j++) gather(obj.children[j]);
    }
    gather(node);
    const vertices = new Float32Array(n * 3),
      normals = new Float32Array(n * 3);
    const colors = new Uint8Array(n * 3),
      indices = new Uint16Array(count);
    basis.copy(node.matrixWorld).invert();
    let v0 = 0,
      i0 = 0;
    for (const obj of parts) {
      const geo = obj.geometry,
        attrs = geo.attributes,
        pos = attrs.position,
        rgb = attrs.color,
        c = obj.tint;
      matrix.multiplyMatrices(basis, obj.matrixWorld);
      normal.getNormalMatrix(matrix);
      for (let i = 0; i < pos.count; i++) {
        const k = 3 * (v0 + i);
        temp.fromBufferAttribute(pos, i).applyMatrix4(matrix).toArray(vertices, k);
        temp.fromBufferAttribute(attrs.normal, i).applyNormalMatrix(normal).toArray(normals, k);
        colors[k] = Math.round(255 * Math.min(1, rgb ? rgb.getX(i) : c.r));
        colors[k + 1] = Math.round(255 * Math.min(1, rgb ? rgb.getY(i) : c.g));
        colors[k + 2] = Math.round(255 * Math.min(1, rgb ? rgb.getZ(i) : c.b));
      }
      if (geo.index) {
        const ix = geo.index.array;
        for (let i = 0; i < ix.length; i++) indices[i0++] = v0 + ix[i];
      } else {
        for (let i = 0; i < pos.count; i++) indices[i0++] = v0 + i;
      }
      v0 += pos.count;
    }
    layers.push({
      name,
      parent: keys.get(node.parent),
      offset: node.position.toArray(),
      vertices,
      normals,
      colors,
      indices,
    });
  }
  return layers;
}
function instance(T, key, build) {
  let entries = cache.get(T);
  if (!entries) {
    entries = new Map();
    cache.set(T, entries);
  }
  if (!entries.has(key)) entries.set(key, collect(T, build()));
  const layers = entries.get(key),
    nodes = {},
    geometries = [];
  const root = new T.Group();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    // Preserve the dark fur and warm skin under the Island’s dusk and night palettes.
    toneMapped: false,
    side: T.DoubleSide,
    roughness: 0.64,
    metalness: 0,
  });
  // The island's sun and moon both sit behind the characters. Lift the
  // vertex colors locally without adding a light to every scene material.
  material.color.setScalar(1.6);
  for (const layer of layers) {
    const pivot = group(T, layer.parent ? nodes[layer.parent] : root, ...layer.offset);
    pivot.name = layer.name;
    nodes[layer.name] = pivot;
    if (!layer.indices.length) continue;
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(layer.vertices, 3));
    geo.setAttribute("normal", new T.BufferAttribute(layer.normals, 3));
    geo.setAttribute("color", new T.BufferAttribute(layer.colors, 3, true));
    geo.setIndex(new T.BufferAttribute(layer.indices, 1));
    geo.computeBoundingSphere();
    geometries.push(geo);
    pivot.add(new T.Mesh(geo, material));
  }
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
    material.dispose();
  }
  return { root, nodes, dispose };
}

// A five-point star on Nova's palm and Lunis's wand. Both layers are
// batched with their parent, so the gold rim costs no extra draws.
function addStar(T, parent) {
  const outline = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.091 : 0.169;
    const angle = i * Math.PI / 5;
    outline[i ? "lineTo" : "moveTo"](r * Math.sin(angle), r * Math.cos(angle));
  }
  outline.closePath();
  const rim = part(T, parent, new T.ExtrudeGeometry(outline, {
    depth: 0.035, bevelThickness: 0.019, bevelSize: 0.015, bevelSegments: 1,
  }), "#ffbd29");
  rim.position.z = -0.017;
  const face = part(T, parent, new T.ExtrudeGeometry(outline, {
    depth: 0.024, bevelThickness: 0.01, bevelSize: 0.007, bevelSegments: 1,
  }), "#fff079");
  face.position.z = 0.038;
  face.scale.set(0.8, 0.8, 1);
}

// Nova. +Z forward. Facial surfaces, textile folds and hair locks use vertex-painted contours.
// Compact standing proportions. Keep the shoulders, eyes and feet on their original pivots.
const novaHipHeight = 0.836;
const novaScale = 0.656;
function novaShape(T, star) {
  let root = new T.Group();
  const { PI: p, sin: S, cos: C, sqrt: R, abs: A, max: M, min: m, pow: Q, exp: E } = Math,
    tau = 2 * p;
  const palette = new Map();
  function col(key) {
    let c = palette.get(key);
    if (!c) {
      c = new T.Color(key);
      palette.set(key, c);
    }
    return c.clone();
  }
  const V = (...a) => new T.Vector3(...a),
    mix = (a, b, t) => a * (1 - t) + b * t,
    sat = (a) => M(0, m(1, a)),
    soft = (a) => sat(a) ** 2 * (3 - 2 * sat(a)),
    fade = (a, b, t) => soft((t - a) / (b - a));
  function g(par, x = 0, y = 0, z = 0) {
    let o = new T.Group();
    o.position.set(x, y, z);
    par.add(o);
    return o;
  }
  function mesh(parent, geometry, color) {
    return part(T, parent, geometry, color);
  }
  function orb(parent, color, style, x, y, z, a, b = a, c = a, n = 18) {
    n = M(5, Math.round(n * 0.39));
    let o = mesh(parent, new T.SphereGeometry(1, n, M(4, Math.ceil(n * 0.68))), color, style);
    o.scale.set(a, b, c);
    o.position.set(x, y, z);
    return o;
  }
  function surface(parent, n, k, fn, paint, style = 0, wrap = false, reverse = false) {
    let pts = [],
      rgb = [],
      idx = [],
      vertex = typeof paint === "function",
      w = wrap ? n : n + 1;
    for (let j = 0; j <= k; j++)
      for (let i = 0; i < w; i++) {
        let u = i / n,
          v = j / k,
          point = fn(u, v);
        pts.push(...point);
        if (vertex) {
          let a = paint(u, v, ...point);
          rgb.push(...(a.isColor ? a : col(a)).toArray());
        }
        if (j < k && i < n) {
          let a = j * w + i,
            b = j * w + ((i + 1) % w);
          if (!reverse) idx.push(a, b, a + w, a + w, b, b + w);
          else idx.push(a, a + w, b, a + w, b + w, b);
        }
      }
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (vertex) geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    return mesh(parent, geo, vertex ? null : paint, style);
  }
  function spline(a) {
    return new T.CatmullRomCurve3(
      a.map((x) => V(...x)),
      false,
      "catmullrom",
      0.5,
    );
  }
  function sweep(parent, path, width, paint, style = 0, n = 20, k = 9, ratio = 1, up = [0, 0, 1]) {
    let curve = spline(path),
      ref = V(...up),
      pts = [];
    for (let i = 0; i <= n; i++) {
      let t = i / n,
        d = curve.getTangent(t),
        a = d.clone().cross(ref).normalize(),
        b = a.clone().cross(d).normalize();
      let r = typeof width === "function" ? width(t) : width;
      pts.push([
        curve.getPoint(t),
        a.multiplyScalar(r),
        b.multiplyScalar(r * (typeof ratio === "function" ? ratio(t) : ratio)),
      ]);
    }
    return surface(
      parent,
      k,
      n,
      (u, t) => {
        let [pos, a, b] = pts[Math.round(t * n)];
        return pos
          .clone()
          .addScaledVector(a, C(u * tau))
          .addScaledVector(b, S(u * tau))
          .toArray();
      },
      paint,
      style,
      true,
      true,
    );
  }
  const skin = "#ffd1ab",
    red = "#e71b2f",
    ink = "#2d111b";
  let torso = g(root, 0, novaHipHeight, 0),
    head = g(torso, 0, 0.817, 0.038);
  head.name = "Nova head";
  const cheek = (y) => 0.29 * (1 - 0.073 * (1 - fade(-0.27, -0.082, y))),
    z = (x, y) => 0.253 * R(M(0.00001, 1 - (x / cheek(y)) ** 2 - (y / 0.29) ** 2)) + 0.016;
  surface(
    head,
    36,
    26,
    (u, v) => {
      let a = u * tau,
        b = (v - 0.5) * p,
        y = 0.29 * S(b);
      let x = cheek(y) * S(a) * C(b),
        fz = 0.253 * C(a) * C(b) + 0.016;
      let nose = 0.006 * E(-((x / 0.017) ** 2 + ((y + 0.087) / 0.018) ** 2)) * fade(0, 0.18, fz);
      return [x, y, fz + nose];
    },
    (u, v, x, y, d) => {
      let blush =
        E(-(((A(x) - 0.158) / 0.077) ** 2 + ((y + 0.115) / 0.046) ** 2)) * fade(0, 0.14, d);
      let tone = col("#ffdab9")
        .lerp(col("#f47777"), blush * 0.78)
        .lerp(col("#f8af88"), 0.44 * fade(-0.165, -0.29, y));
      return tone;
    },
    5,
    true,
  );
  // Eye lenses and raised ink contours are fitted to the cheeks.
  let eyes = g(head, 0, -0.044, 0),
    closed = g(head, 0, -0.044, 0),
    sides = [-1, 1];
  for (let s of sides) {
    let ear = g(head, s * 0.294, -0.087, 0.057);
    ear.rotation.z = -s * 0.45;
    ear.rotation.y = s * 0.4;
    orb(ear, skin, 5, 0, 0, 0, 0.042, 0.069, 0.033);
    orb(ear, "#ec916d", 5, 0, 0, 0.025, 0.027, 0.049, 0.012);
    orb(ear, skin, 5, -s * 0.014, -0.011, 0.035, 0.019, 0.026, 0.008);
    let eye = g(eyes, s * 0.115, 0, 0);
    let X = (x) => s * (0.115 + x * 1.08),
      Y = (y) => -0.044 + y * 1.12;
    let relief = (x, y, l) =>
      z(X(x), Y(y)) + 0.003 + l + 0.011 * M(0, 1 - (x / 0.066) ** 2 - (y / 0.062) ** 2);
    let lens = (x, y, l) => [s * x * 1.08, y * 1.12, relief(x, y, l)];
    let hi = (u) => 0.056 * Q(M(0, S(p * u)), 0.62) + 0.005 * (2 * u - 1) - 0.005,
      lo = (u) => -0.044 * Q(M(0, S(p * u)), 0.56) + 0.005 * (2 * u - 1) - 0.005;
    surface(
      eye,
      14,
      5,
      (u, v) => lens(0.132 * u - 0.066, mix(lo(u), hi(u), v), 0),
      (u, v) => col("#fff9ed").lerp(col("#c69c97"), 0.5 * fade(0.6, 1, v)),
      5,
      false,
      s < 0,
    );
    // Dark limbal band, honey iris, amber lower ring.
    surface(
      eye,
      18,
      7,
      (u, v) => lens(-0.002 + 0.049 * v * C(u * tau), -0.001 + 0.048 * v * S(tau * u), 0.002),
      (u, v, x, y) => {
        let c = col("#381418")
          .lerp(col("#c76518"), fade(0.018, -0.039, y))
          .lerp(col("#ffd558"), fade(-0.012, -0.048, y));
        c.lerp(col("#4d211d"), fade(0.87, 1, v) * 0.96);
        return c.multiplyScalar(0.96 + 0.085 * C(u * 30 * tau) + 0.045 * C(u * 17 * tau));
      },
      6,
      true,
      s > 0,
    );
    surface(
      eye,
      16,
      3,
      (u, v) => lens(-0.002 + 0.030 * v * C(u * tau), 0.009 + 0.032 * v * S(u * tau), 0.0035),
      "#190d17",
      6,
      true,
      s > 0,
    );
    function lash(list, r, c = ink, style = 0) {
      return sweep(
        eye,
        list.map(([a, b]) => lens(a, b, 0.0047)),
        r,
        c,
        style,
        6,
        4,
      );
    }
    lash(
      Array.from({ length: 11 }, (_, i) => [(0.132 * i) / 10 - 0.066, hi(i / 10)]),
      (t) => 0.002 + 0.0061 * Q(S(t * p), 0.58) + 0.003 * t,
    );
    lash(
      [
        [-0.066, -0.01],
        [-0.061, -0.023],
        [-0.053, -0.032],
        [-0.04, -0.037],
      ],
      (t) => 0.0023 * (1 - t),
    );
    lash(
      [
        [0.066, 0],
        [0.06, -0.018],
        [0.052, -0.027],
        [0.04, -0.036],
      ],
      (t) => 0.0032 * (1 - t),
    );
    for (let j = 0; j < 3; j++) {
      let u = 0.98 - j * 0.115,
        x = 0.132 * u - 0.066,
        y = hi(u);
      lash(
        [
          [x - 0.006, y + 0.002],
          [x + 0.012, y + 0.004],
          [x + 0.021 - j * 0.004, y + 0.015 + 0.003 * j],
        ],
        (t) => 0.006 * (1 - t) ** 1.4 + 0.0001,
      );
    }
    lash(
      [
        [-0.057, 0.026],
        [-0.035, 0.053],
        [-0.003, 0.061],
        [0.018, 0.06],
      ],
      (t) => 0.0016 * S(t * p),
      "#b87560",
      5,
    );
    for (let [x, y, r, c] of [
      [-0.016 * s, 0.025, 0.014, "#fffdfb"],
      [-0.032 * s, 0.01, 0.005, "#fff7e7"],
      [0.02 * s, -0.023, 0.007, "#fff2ba"],
      [0.004 * s, -0.032, 0.0027, "#fffbd9"],
    ]) {
      let [a, b, d] = lens(x, y, 0.0065);
      orb(eye, c, 1, a, b, d, r, r, 0.004, r > 0.01 ? 22 : 12);
    }
    let lid = g(closed, s * 0.115, 0, 0);
    let closedLash = (points, w) =>
      sweep(
        lid,
        points.map(([x, y]) => [s * x * 1.08, y * 1.12, relief(x, y, 0.013)]),
        w,
        ink,
        0,
        8,
        4,
      );
    closedLash(
      [
        [-0.054, -0.005],
        [-0.023, 0.018],
        [0.008, 0.023],
        [0.04, 0.018],
        [0.066, 0.006],
      ],
      (t) => 0.0002 + 0.008 * Q(S(t * p), 0.6),
    );
    for (let j = 0; j < 2; j++)
      closedLash(
        [
          [0.034 + 0.013 * j, 0.016 - 0.005 * j],
          [0.05 + 0.012 * j, 0.017 - 0.004 * j],
          [0.059 + 0.012 * j, 0.03 - 0.007 * j],
        ],
        (t) => 0.004 * (1 - t) + 0.0001,
      );
    let brow = [
      [-0.05, 0.117],
      [-0.026, 0.132],
      [0.002, 0.138],
      [0.023, 0.135],
      [0.044, 0.126],
    ];
    sweep(
      head,
      brow.map(([x, y]) => [X(x), Y(y), z(X(x), Y(y)) + 0.003]),
      (t) => 0.0046 * Q(S(t * p), 0.7) + 0.0001,
      "#231c2b",
      0,
      7,
      4,
    );
  }
  // Open smile with a rounded upper row and a soft tongue.
  const lip = g(head, 0, -0.153, 0.224);
  let mouthTop = (u) => 0.034 * Q(M(0.0001, S(p * u)), 0.54) + 0.008,
    mouthLow = (u) => -0.075 * Q(M(0.0001, S(p * u)), 0.55) + 0.008;
  function lipPt(a, b, d = 0) {
    return [a, b, z(a, b - 0.153) - 0.224 + 0.005 + d + 0.01 * (1 - (a / 0.08) ** 2)];
  }
  surface(
    lip,
    16,
    7,
    (u, v) => lipPt(0.134 * u - 0.067, mix(mouthLow(u), mouthTop(u), v)),
    (u, v) => col("#cc3c47").lerp(col("#68111e"), v),
    5,
  );
  surface(
    lip,
    16,
    3,
    (u, v) =>
      lipPt(
        0.134 * u - 0.067,
        mix(mouthLow(u), mouthLow(u) + 0.066 * Q(M(0, S(p * u)), 1.14), v),
        0.002,
      ),
    (u, v) => col("#ff8978").lerp(col("#eb5c5b"), v),
    5,
  );
  surface(
    lip,
    8,
    2,
    (a, v) => {
      let u = 0.18 + 0.64 * a;
      return lipPt(
        0.134 * u - 0.067,
        mouthTop(u) - 0.012 * Q(M(0, S(a * p)), 0.35) * (1 - v),
        0.0025,
      );
    },
    "#fffdf5",
    1,
  );
  for (let fn of [mouthTop, mouthLow])
    sweep(
      lip,
      Array.from({ length: 15 }, (_, i) => lipPt((0.134 * i) / 14 - 0.067, fn(i / 14), 0.003)),
      (t) => (fn === mouthTop ? 0.0028 : 0.0016),
      "#88283c",
      0,
      12,
      4,
    );
  // Blue-black hair with cool reflected light on the crown
  const hair = "#0b0913",
    mid = "#171822",
    light = "#565e8d";
  function locks(u, v, x, y, z) {
    return col(hair)
      .lerp(col(mid), sat(0.72 * fade(-0.24, 0.17, y) + 0.22 * C(tau * 19 * u)))
      .lerp(col(light), 0.25 * E(-(((y - 0.133) / 0.046) ** 2)));
  }
  surface(
    head,
    30,
    9,
    (u, v) => {
      let a = tau * u,
        b = p / 2 - v * (1.012 + 0.086 * S(a * 5 - 0.3) + 0.835 * fade(0.84, -0.5, C(a)));
      return [0.328 * S(a) * C(b), 0.011 + 0.326 * S(b), -0.023 + 0.318 * C(a) * C(b)];
    },
    locks,
    4,
    true,
    true,
  );
  // Layered tapering locks.
  let fringe = [
    [
      [0.067, 0.303, 0.091],
      [0.05, 0.264, 0.176],
      [0.02, 0.174, 0.243],
      [-0.022, 0.091, 0.28],
      [-0.057, 0.049, 0.267],
    ],
    [
      [0.041, 0.301, 0.097],
      [-0.025, 0.262, 0.186],
      [-0.068, 0.171, 0.248],
      [-0.101, 0.087, 0.26],
      [-0.164, 0.027, 0.239],
    ],
    [
      [-0.019, 0.306, 0.094],
      [-0.115, 0.253, 0.181],
      [-0.158, 0.16, 0.235],
      [-0.208, 0.042, 0.208],
      [-0.26, -0.005, 0.155],
    ],
    [
      [0.063, 0.292, 0.109],
      [0.11, 0.227, 0.209],
      [0.163, 0.154, 0.228],
      [0.222, 0.098, 0.185],
      [0.255, 0.019, 0.126],
    ],
    [
      [0.056, 0.314, 0.062],
      [0.165, 0.256, 0.145],
      [0.231, 0.159, 0.156],
      [0.26, 0.082, 0.145],
      [0.274, 0.038, 0.123],
    ],
  ];
  function strand(parent, path, w, depth = 1, color = 0) {
    let paint = (u, v, x, y, z) =>
      col("#070712")
        .lerp(
          col("#242536"),
          sat(0.3 + color + 0.19 * S(tau * u) + 0.17 * S(v * 5) + 0.055 * C(9 * u * tau)),
        )
        .lerp(col("#707e9e"), 0.29 * E(-(((y - 0.149 - 0.018 * S(17 * x)) / 0.032) ** 2)));
    const f = (t) => w * (0.18 * (1 - t) + 0.9 * Q(M(0, S(t * p)), 0.67)) * (1 - 0.35 * t) + 0.0001;
    sweep(parent, path, f, paint, 4, 10, 6, depth);
  }
  strand(
    head,
    [
      [-0.099, 0.269, 0.112],
      [-0.189, 0.206, 0.175],
      [-0.233, 0.127, 0.169],
      [-0.252, 0.053, 0.15],
      [-0.273, 0.028, 0.143],
    ],
    0.045,
    0.77,
    0.16,
  );
  strand(
    head,
    [
      [0.043, 0.303, 0.083],
      [0.058, 0.264, 0.159],
      [0.071, 0.197, 0.209],
      [0.109, 0.17, 0.23],
      [0.168, 0.136, 0.223],
    ],
    0.034,
    0.52,
    0.055,
  );
  fringe.forEach((a, i) => strand(head, a, [0.045, 0.059, 0.07, 0.054, 0.047][i], 0.53, 0.045 * i));

  for (let s of sides) {
    let side = g(head);
    // Sweep the locks behind the raised shoulder for the toss.
    if (star && s > 0) side.rotation.x = 0.32;
    // A dark continuous layer under the individually curled locks.
    surface(
      side,
      15,
      6,
      (u, v) => {
        let a = u * 1.78,
          ry = 0.303 + 0.072 * fade(0, 1, v),
          y = 0.04 - 0.364 * v + 0.013 * S(a * 19) * v * v;
        return [s * ry * S(a), y, -0.058 - (0.271 + 0.019 * C(a * 6)) * C(a)];
      },
      (u, v) => col("#0a0816").lerp(col("#1b1730"), 0.19 + 0.11 * C(u * 21)),
      4,
      false,
      s > 0,
    );

    for (let i = 0; i < 8; i++) {
      let a = 0.35 + i * 0.237,
        x = S(a),
        d = -C(a),
        j = 0.01 * S(i * 24.7),
        l = 0.373 + 0.041 * C(i * 1.4),
        amp = 0.036 * S(i * 1.75);
      let path = [
        [s * 0.111 * x, 0.305, 0.105 * d],
        [s * 0.258 * x, 0.209, 0.255 * d - 0.018],
        [s * 0.319 * x, 0.048, 0.307 * d - 0.032],
        [s * 0.355 * x, -0.099, 0.297 * d - 0.051],
        [s * (0.421 + amp) * x, -0.221, 0.306 * d - 0.062],
        [s * (0.445 + amp) * x, -0.305, 0.296 * d - 0.041],
        [s * (0.389 + amp) * x, -l, 0.287 * d + j - 0.014],
      ];
      strand(side, path, 0.087, 0.91, 0.08 * (i % 3));
    }
    let flip = (a) => a.map(([x, y, z]) => [s * x, y, z]);
    strand(
      side,
      flip([
        [0.293, 0.134, 0.062],
        [0.319, 0.055, 0.05],
        [0.327, -0.085, 0.034],
        [0.315, -0.174, 0.022],
        [0.342, -0.244, 0.009],
        [0.304, -0.316, 0.034],
      ]),
      0.063,
      0.71,
      0.017,
    );
    strand(
      side,
      flip([
        [0.117, 0.284, 0.101],
        [0.231, 0.225, 0.118],
        [0.286, 0.094, 0.114],
        [0.289, -0.069, 0.093],
        [0.326, -0.163, 0.094],
        [0.389, -0.256, 0.041],
        [0.333, -0.37, 0.055],
      ]),
      0.072,
      0.77,
      0.02,
    );
    strand(
      side,
      flip([
        [0.163, 0.26, 0.115],
        [0.252, 0.16, 0.144],
        [0.278, 0.028, 0.154],
        [0.268, -0.067, 0.163],
        [0.243, -0.125, 0.154],
        [0.211, -0.153, 0.126],
      ]),
      0.047,
      0.64,
      0.11,
    );
    strand(
      side,
      flip([
        [0.292, -0.015, 0.054],
        [0.258, -0.127, 0.106],
        [0.209, -0.213, 0.116],
        [0.201, -0.266, 0.113],
        [0.243, -0.307, 0.089],
      ]),
      0.028,
      0.7,
      0.17,
    );
    strand(
      side,
      flip([
        [0.249, 0.173, 0.029],
        [0.326, 0.04, 0.039],
        [0.35, -0.073, 0.052],
        [0.459, -0.198, 0.047],
        [0.482, -0.267, 0.046],
        [0.455, -0.326, 0.015],
      ]),
      0.023,
      0.76,
      0.05,
    );
    strand(
      side,
      flip([
        [0.263, 0.164, 0.011],
        [0.341, 0.016, -0.001],
        [0.369, -0.081, 0.012],
        [0.486, -0.182, 0.025],
        [0.52, -0.249, 0.013],
        [0.511, -0.291, 0.004],
      ]),
      0.007,
      0.74,
      0.14,
    );
  }
  // Scarlet horns catch a warm light on the inner curve.
  for (let s of sides) {
    let path = [
      [s * 0.186, 0.202, 0.01],
      [s * 0.235, 0.249, 0.007],
      [s * 0.254, 0.304, 0.005],
      [s * 0.252, 0.37, 0.004],
      [s * 0.228, 0.43, 0.005],
    ];
    sweep(
      head,
      path,
      (t) => 0.075 * Q(1 - t, 0.72) + 0.00025,
      (u, v) => col("#bf0c25").lerp(col("#ff3523"), sat(0.41 + S(u * tau) * 0.26 + v * 0.28)),
      0,
      11,
      10,
      0.86,
    );
  }
  let bow = g(head, 0.207, 0.225, 0.231);
  bow.rotation.z = -0.24;
  bow.rotation.y = 0.22;
  for (let s of sides) {
    surface(
      bow,
      10,
      7,
      (u, v) => {
        let w = 0.0002 + 0.071 * (1 - v) ** 0.23 * (0.36 + 1.39 * v),
          a = u * tau;
        return [s * (0.008 + 0.104 * v), w * C(a), w * 0.51 * S(a) + 0.003 * C(4 * a) * S(p * v)];
      },
      (u, v, x, y, d) =>
        col("#ec0c21").lerp(col("#ae0c20"), 0.63 * E(-((y / 0.009) ** 2)) * fade(0.7, 0, v)),
      0,
      true,
      s < 0,
    );
  }
  orb(bow, red, 0, 0, 0, 0.022, 0.03, 0.035, 0.028);
  // Gold star on the bow matches Lunis’s wand. The pin batches with the head.
  surface(
    bow,
    10,
    2,
    (u, v) => {
      const a = u * tau;
      const r = v * (Math.round(u * 10) % 2 === 0 ? 0.038 : 0.019);
      return [S(a) * r, C(a) * r, 0.054 + 0.012 * (1 - v)];
    },
    (u, v) => col("#fff9b3").lerp(col("#ffb633"), v),
    0,
    true,
  );
  // Sleeveless tunic with a continuous rippled skirt.
  const dress = g(torso);
  function section(a, t) {
    let b = fade(0, 0.47, t),
      bottom = Q(1 - b, 1.3);
    let waves = 0.6 * C(5 * a + 0.5 + b * 0.45) + 0.3 * C(8 * a - 0.23) + 0.13 * C(12 * a + 1.33),
      frill = waves * bottom;
    let y =
      mix(-0.328, 0.456, t) +
      bottom * (0.027 * S(a * 5 + 1.3) + 0.012 * S(a * 9) + 0.017 * S(2 * a));
    let collar = Q(m(1, M(0, (t - 0.71) / 0.29)), 3.5);
    y -=
      collar *
      (0.106 * Q(M(0, C(a)), 3) * fade(-0.3, 1, C(a)) +
        0.036 * Q(M(0, -C(a)), 2) +
        0.039 * Q(A(S(a)), 4));
    let end = 1 - fade(0.4, 0.557, t);
    let r =
      0.151 +
      0.24 * Q(end, 0.82) * Q(M(0, 1 - t / 0.55), 1.52) +
      0.041 * frill +
      0.047 * fade(0.49, 0.91, t) -
      0.001 * fade(0.89, 1, t);
    let dep =
      0.112 +
      0.185 * Q(end, 0.82) * Q(M(0, 1 - t / 0.55), 1.68) +
      0.036 * frill +
      0.038 * fade(0.49, 0.83, t) -
      0.055 * fade(0.84, 1, t);
    let wrap = E(-(((t - 0.57 + 0.032 * S(3 * a - 0.44)) / 0.028) ** 2));
    return [S(a) * (r + 0.004 * wrap), y, C(a) * (dep + 0.005 * wrap)];
  }
  surface(
    dress,
    36,
    17,
    (u, v) => section(u * tau, v),
    (u, t, x, y, z) =>
      col("#e41125")
        .lerp(col("#fd3026"), fade(0.49, 0, t) * (0.34 + 0.26 * S(5 * u * tau + 0.6)))
        .lerp(
          col("#991222"),
          0.29 * E(-(((t - 0.58 + 0.032 * S(3 * u * tau - 0.44)) / 0.032) ** 2)),
        ),
    0,
    true,
  );
  surface(
    dress,
    36,
    2,
    (u, v) => {
      let [x, y, z] = section(u * tau, 0);
      return [x * (1 - 0.7 * v), y + 0.12 * Q(v, 1.2), z * (1 - 0.7 * v)];
    },
    "#991327",
    0,
    true,
    true,
  );
  orb(torso, skin, 5, 0, 0.391, 0.001, 0.164, 0.067, 0.105, 32);
  for (let s of sides) {
    let strap = [
      [s * 0.115, 0.351, 0.102],
      [s * 0.121, 0.403, 0.08],
      [s * 0.138, 0.449, 0.041],
      [s * 0.14, 0.452, 0.001],
      [s * 0.138, 0.446, -0.041],
      [s * 0.129, 0.392, -0.084],
      [s * 0.115, 0.342, -0.105],
    ];
    let curve = spline(strap);
    surface(
      torso,
      2,
      8,
      (u, v) => {
        let f = curve.getPoint(v),
          n = curve
            .getTangent(v)
            .cross(V(1, 0, 0))
            .normalize(),
          m = (u - 0.5) * 0.049;
        return [f.x + m, f.y + n.y * m * m * 7, f.z + n.z * m * m * 7];
      },
      red,
      0,
    );
  }

  sweep(
    torso,
    [
      [0, 0.382, 0.005],
      [0, 0.487, 0.018],
      [0, 0.586, 0.035],
    ],
    (t) => 0.073 - 0.017 * S(p * t),
    skin,
    5,
    5,
    10,
  );
  // curved tail in silhouette
  let tail = g(torso, -0.127, -0.132, -0.111);
  const path = [
    [0, 0, 0],
    [-0.113, -0.056, -0.055],
    [-0.273, -0.024, -0.04],
    [-0.365, 0.035, -0.011],
    [-0.402, 0.136, 0.041],
    [-0.444, 0.230, 0.097],
  ];
  sweep(tail, path, (t) => 0.021 - 0.009 * t, "#361825", 0, 18, 7);
  // Keep the point just inside the tapered stem. Both faces share the same
  // gently rounded rim, so the heart also reads from behind the island.
  const tip = g(tail, ...path[path.length - 1]);
  tip.rotation.z = 0.24;
  tip.rotation.x = -0.13;
  const heart = new T.Shape();
  heart.moveTo(0, -0.006);
  heart.bezierCurveTo(-0.023, 0.019, -0.099, 0.068, -0.099, 0.120);
  heart.bezierCurveTo(-0.099, 0.183, -0.034, 0.195, 0, 0.135);
  heart.bezierCurveTo(0.034, 0.195, 0.099, 0.183, 0.099, 0.120);
  heart.bezierCurveTo(0.099, 0.068, 0.023, 0.019, 0, -0.006);
  const edge = new T.ExtrudeGeometry(heart, {
    depth: 0.028, bevelEnabled: true, bevelSegments: 3,
    bevelThickness: 0.010, bevelSize: 0.006, curveSegments: 9,
  });
  edge.translate(0, 0, -0.014);
  mesh(tip, edge, "#4a152c");
  // Inlaid red enamel picks up the bow and lets the rim keep its dark outline.
  const inset = new T.ExtrudeGeometry(heart, {
    depth: 0.044, bevelEnabled: true, bevelSegments: 3,
    bevelThickness: 0.009, bevelSize: 0.005, curveSegments: 9,
  });
  inset.scale(0.825, 0.805, 1);
  inset.translate(0, 0.021, -0.022);
  mesh(tip, inset, "#ee2346");
  // Pair of independent chains. Palms and all five digits follow the wrist.
  for (let s of sides) {
    let upper = g(torso, s * 0.179, 0.383, 0.003),
      lower = g(upper, 0, -0.252, 0),
      palm = g(lower, 0, -0.24, 0);
    let cap = (par, path, w) => sweep(par, path, w, skin, 5, 5, 7);
    orb(upper, skin, 5, 0, 0, 0, 0.071, 0.071, 0.071, 20);
    cap(
      upper,
      [
        [0, 0, 0],
        [0, -0.082, 0.003],
        [0, -0.19, 0.004],
        [0, -0.252, 0],
      ],
      (t) => 0.0705 - 0.019 * t + 0.003 * S(t * tau),
    );
    orb(lower, skin, 5, 0, 0, 0, 0.052, 0.052, 0.052, 16);
    cap(
      lower,
      [
        [0, 0, 0],
        [0, -0.08, 0.004],
        [0, -0.156, 0.004],
        [0, -0.24, 0],
      ],
      (t) => 0.0515 - 0.018 * t + 0.008 * S(t * tau * 0.83),
    );
    orb(palm, skin, 5, 0, 0, 0, 0.029, 0.032, 0.029, 14);
    orb(palm, skin, 5, 0, -0.046, 0, 0.051, 0.062, 0.029, 20);
    orb(palm, skin, 5, -s * 0.025, -0.043, 0.008, 0.033, 0.048, 0.026);
    let thumb = g(palm, -s * 0.033, -0.039, 0.009);
    thumb.rotation.z = -s * 0.99;
    thumb.rotation.x = -0.27;
    cap(
      thumb,
      [
        [0, 0, 0],
        [0, -0.025, 0.006],
        [0.008 * s, -0.047, 0.007],
        [s * 0.017, -0.061, 0.011],
      ],
      (t) => 0.02 - 0.008 * t,
    );
    orb(thumb, skin, 5, 0.017 * s, -0.061, 0.011, 0.012, 0.012, 0.012, 12);
    for (let j = 0; j < 4; j++) {
      let a = j - 1.5;
      let kn = g(palm, s * a * 0.0215, -0.081 + 0.004 * a * a, 0.001);
      kn.rotation.z = s * (a * 0.22 - 0.04);
      kn.rotation.x = -0.067;
      let d = [0.065, 0.079, 0.069, 0.053][j],
        r = [0.013, 0.013, 0.0125, 0.011][j];
      sweep(
        kn,
        [
          [0, 0, 0],
          [0, -d * 0.5, 0],
          [-s * 0.003, -d, 0.007],
        ],
        (t) => r * (1.07 - 0.23 * t),
        skin,
        5,
        3,
        5,
      );
      orb(kn, skin, 5, -s * 0.003, -d, 0.007, r * 0.84, r * 0.88, r * 0.84, 10);
    }
    // Only the Star Toss variant holds a star. The Island animates its projectile.
    const reaching = star && s === 1;
    if (reaching) upper.scale.setScalar(1.11);
    upper.rotation.set(reaching ? -0.025 : -0.06, 0, reaching ? 1.765 : s * 0.59, "ZXY");
    lower.rotation.set(reaching ? -0.05 : -0.28, 0, reaching ? 0.36 : -s * 0.31, "ZXY");
    palm.rotation.set(0, reaching ? 0.32 : -s * 0.55, reaching ? 0.18 : 0.02);
  }
  if (star) {
    const held = g(torso, 0.54 / novaScale, 1.02 / novaScale - novaHipHeight, 0.03 / novaScale);
    held.scale.setScalar(0.71);
    held.rotation.z = -0.12;
    addStar(T, held);
  }
  // Slightly asymmetric stance, flared boot cuffs and rounded toes.
  for (let s of sides) {
    let leg = g(root, s * 0.113, 0.68, s * 0.036);
    leg.rotation.y = s * 0.12;
    let lift = s > 0 ? 0.023 : -0.009;
    let pts = [
      [0, 0, 0],
      [s * lift * 0.38, -0.13, 0.015],
      [s * lift, -0.268, 0.035],
      [s * lift * 1.6, -0.391, 0.007],
      [s * lift * 2, -0.522, -0.01],
    ];
    sweep(leg, pts, (t) => 0.105 - 0.045 * t + 0.006 * S(3.4 * p * t), skin, 5, 10, 9);
    let boot = g(leg, s * lift * 2, -0.68, -0.013);
    orb(boot, "#8d1022", 0, 0, 0.03, 0.044, 0.099, 0.03, 0.154, 24);
    orb(boot, red, 0, 0, 0.076, 0.048, 0.098, 0.062, 0.15, 26);
    orb(boot, red, 0, 0, 0.104, -0.011, 0.091, 0.103, 0.099);
    sweep(
      boot,
      [
        [0, 0.09, 0.002],
        [0, 0.141, 0.001],
        [0, 0.206, 0.002],
      ],
      (t) => 0.087 - 0.013 * S(p * t),
      red,
      0,
      4,
      10,
    );
    sweep(
      boot,
      [
        [0, 0.171, 0],
        [0, 0.205, 0],
        [0, 0.23, 0],
      ],
      (t) => 0.084 + 0.009 * Q(S(t * p), 0.43),
      red,
      0,
      5,
      11,
    );
    let rim = mesh(boot, new T.TorusGeometry(0.074, 0.011, 5, 12), "#ba1328");
    rim.position.y = 0.229;
    rim.rotation.x = p / 2;
    let seam = mesh(boot, new T.TorusGeometry(0.081, 0.004, 4, 12), "#ac1426");
    seam.position.y = 0.17;
    seam.rotation.x = p / 2;
  }
  return { root, torso, head, eyes, closed, tail };
}

function lunisShape(T) {
  const { cos, PI: pi } = Math;
  const grp = (...args) => group(T, ...args);
  function draw(parent, geometry, color, position, scale) {
    const node = part(T, parent, geometry, color);
    if (position) node.position.set(...position);
    if (scale) node.scale.set(...scale);
    return node;
  }
  function trail(parent, color, points, r) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    return draw(parent, new T.TubeGeometry(curve, 10, r, 5), color);
  }
  function ellipse(parent, color, pos, size, k, n) {
    n = Math.max(5, Math.round(n * 0.31));
    return draw(
      parent,
      new T.SphereGeometry(1, n, Math.max(4, Math.round(n * 0.67))),
      color,
      pos,
      size,
    );
  }

  const hut = trail;
  const root = grp(),
    body = grp(root),
    chest = grp(body, 0, 0.49, 0),
    head = grp(body, 0, 1.03, 0.015);
  const black = "#322838",
    dark = "#231c2a",
    purple = "#833fcf",
    light = "#a969ff";
  function ell(p, c, x, y, z, w, h, d, k = 4, q = 36) {
    return ellipse(p, c, [x, y, z], [w, h, d], k, q);
  }
  function fur(p, c, x, y, z, w, h, d, fluff = 0) {
    let a = new T.SphereGeometry(1, 22, 16),
      pos = a.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i),
        s = 1 + 0.07 * (1 - y) - 0.08 * Math.max(0, y) + fluff * Math.exp(-((y + 0.42) ** 2) * 9);
      pos.setX(i, pos.getX(i) * s);
      pos.setZ(i, pos.getZ(i) * (1 + 0.068 * (1 - y)));
    }
    a.computeVertexNormals();
    return draw(p, a, c, [x, y, z], [w, h, d], 4);
  }
  let ears = [],
    eyes = grp(head, 0, 0.017, 0),
    hands = [];
  fur(head, "#312834", 0, 0, 0, 0.41, 0.405, 0.39, 0.058);
  fur(chest, black, 0, -0.036, 0, 0.302, 0.379, 0.25);
  ell(chest, "#433441", 0, -0.1, 0.108, 0.237, 0.255, 0.184);
  ell(chest, "#483652", -0.264, -0.118, -0.155, 0.128, 0.125, 0.129);
  for (let s of [-1, 1]) {
    let ear = grp(head, 0.171 * s, 0.292, -0.044);
    ears.push(ear);
    function earShape(c, w, h, off, z, dp) {
      let geo = new T.SphereGeometry(1, 13, 12),
        p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i),
          q = Math.max(0.02, 1 - y * y) ** 0.51;
        p.setX(i, p.getX(i) * q * w + s * 0.024 * cos(y * pi) * 0.75);
        p.setY(i, (y + 1) * h * 0.5 + off);
        p.setZ(i, z + dp * q * p.getZ(i) - 0.033 * y - 0.018 * y * y);
      }
      geo.computeVertexNormals();
      return draw(ear, geo, c, undefined, undefined, 4);
    }
    earShape(dark, 0.136, 0.598, -0.042, 0, 0.095);
    earShape("#b03350", 0.085, 0.428, 0.049, 0.05, 0.058);
    earShape("#f47068", 0.05, 0.296, 0.098, 0.078, 0.036);
    let eye = grp(eyes, s * 0.184, 0, 0.39);
    eye.rotation.y = s * 0.39;
    ell(eye, "#160e1d", 0, 0.002, 0, 0.103, 0.116, 0.048, 6);
    let iris = ell(eye, "#ffffff", 0, -0.004, 0.017, 0.088, 0.098, 0.046, 6);
    let cols = [],
      pc = iris.geometry.attributes.position;
    for (let i = 0; i < pc.count; i++) {
      let y = pc.getY(i),
        c = new T.Color("#53162c").lerp(
          new T.Color("#ff7930"),
          Math.min(1, Math.max(0, 0.25 - 0.74 * y)),
        );
      if (y < -0.52) c.lerp(new T.Color("#ffde65"), Math.min(1, -y - 0.5) * 1.5);
      cols.push(...c.toArray());
    }
    iris.geometry.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
    ell(eye, "#1b0a13", -0.008 * s, 0.017, 0.053, 0.057, 0.063, 0.023, 6);
    ell(eye, "#fffbe7", 0.016, 0.052, 0.073, 0.024, 0.024, 0.011, 1, 20);
    ell(eye, "#ffeb9f", -0.032, -0.049, 0.058, 0.012, 0.012, 0.006, 1, 14);
    ell(eye, "#ffc59b", -0.009, -0.058, 0.056, 0.007, 0.007, 0.008, 1, 14);
    hut(
      head,
      "#161218",
      [
        [s * 0.131, 0.17, 0.371],
        [s * 0.182, 0.186, 0.346],
        [s * 0.237, 0.166, 0.319],
      ],
      0.011,
      6,
    );
    let m = ell(head, "#4c373f", s * 0.063, -0.086, 0.395, 0.115, 0.084, 0.067);
    m.rotation.z = s * 0.08;
    let bl = ell(head, "#874952", s * 0.254, -0.111, 0.345, 0.056, 0.019, 0.011);
    bl.rotation.y = s * 0.61;
    let arm = grp(chest, s * 0.227, 0.063, 0);
    hands.push(arm);
    const paw = grp(arm, s * 0.04, -0.254, 0.025);
    ell(arm, black, s * 0.019, -0.12, 0.01, 0.087, 0.191, 0.102);
    ell(paw, "#372a39", 0, 0, 0, 0.097, 0.104, 0.093);
    for (let j = -1; j < 2; j++)
      ell(paw, "#3f3241", j * 0.049, -0.043, 0.045, 0.043, 0.056, 0.041, 4, 20);
    let leg = grp(body, s * 0.149, 0.209, 0);
    ell(leg, black, 0, -0.035, 0.019, 0.099, 0.144, 0.107);
    ell(leg, black, 0, -0.131, 0.067, 0.121, 0.078, 0.164);
    for (let j = -1; j <= 1; j++)
      ell(leg, "#3a2c3a", j * 0.06, -0.149, 0.164, 0.049, 0.051, 0.066, 4, 20);
  }
  let smile = grp(head, 0, -0.142, 0.437);
  ell(smile, "#1f0d1a", 0, -0.012, 0, 0.068, 0.055, 0.023, 6);
  ell(smile, "#fb9291", 0, -0.032, 0.009, 0.048, 0.03, 0.017, 5);
  for (let s of [-1, 1])
    hut(
      head,
      "#1d1220",
      [
        [0, -0.082, 0.454],
        [s * 0.044, -0.122, 0.463],
        [s * 0.094, -0.125, 0.455],
        [s * 0.124, -0.098, 0.438],
      ],
      0.008,
      6,
    );
  ell(head, "#1e101b", 0, -0.055, 0.46, 0.045, 0.033, 0.026, 6);
  ell(head, "#ffe0ce", -0.007, -0.041, 0.484, 0.012, 0.006, 0.006, 1, 16);
  let tie = grp(chest, 0, 0.116, 0.264);
  for (let s of [-1, 1]) {
    let a = ell(tie, purple, 0.102 * s, 0, 0.006, 0.108, 0.089, 0.055, 0);
    a.rotation.z = 0.24 * s;
    let pc = a.geometry.attributes.position;
    for (let i = 0; i < pc.count; i++) pc.setY(i, pc.getY(i) * (0.96 + s * 0.56 * pc.getX(i)));
    a.geometry.computeVertexNormals();
    ell(tie, light, s * 0.106, 0.019, 0.056, 0.058, 0.014, 0.008, 0).rotation.z = 0.29 * s;
  }
  ell(tie, "#a568f3", 0, 0, 0.05, 0.062, 0.064, 0.043, 0);
  for (let y of [-0.005, -0.104]) ell(chest, "#d39bf9", 0, y, 0.29, 0.022, 0.022, 0.015, 0, 18);
  const wand = grp(body, 0.432, 0.38, 0.229);
  draw(
    wand,
    new T.CylinderGeometry(0.017, 0.021, 0.92, 10),
    "#ffc54e",
    [0, 0.114, 0],
    undefined,
    2,
  );
  for (let y of [-0.343, 0.453]) ell(wand, "#ffe676", 0, y, 0, 0.038, 0.044, 0.039, 2, 18);
  addStar(T, grp(wand, 0, 0.6, 0));

  hands[1].rotation.z = 1.01;
  hands[1].rotation.x = -1.28;
  hands[0].rotation.z = -0.27;
  hands[0].rotation.x = -0.44;
  // Anchor the wand in the paw's own chest-local coordinates.
  chest.add(wand);
  wand.position.set(0.04, -0.254, 0.025).applyEuler(hands[1].rotation).add(hands[1].position);
  wand.position.z += 0.032;
  wand.rotation.z = -0.29;
  wand.rotation.x = 0.119;
  return { root, chest, head, eyes, leftEar: ears[0], rightEar: ears[1] };
}

function blink(time, period, phase) {
  const t = (((time + phase) % period) + period) % period;
  const d = Math.min(t, period - t);
  return d < 0.125 ? 1 - 0.977 * Math.exp(-((d / 0.052) ** 2)) : 1;
}

// Animation only touches private child pivots. Parent movement, game actions,
// time source and render scheduling remain with the Island.
export function createNova(THREE, variant) {
  const star = variant === "star_throw";
  const { root, nodes, dispose } = instance(THREE, star ? "nova/star" : "nova", () =>
    novaShape(THREE, star),
  );
  const { root: feet, torso, head, eyes, closed, tail } = nodes;
  feet.scale.setScalar(novaScale);
  head.scale.setScalar(1.135);
  root.name = "Nova";
  function update(timeSeconds = 0) {
    const t = timeSeconds,
      breath = Math.sin(t * 1.86),
      open = blink(t, 4.71, 2.82);
    torso.position.y = novaHipHeight + 0.006 * breath;
    head.rotation.z = -0.063 + 0.044 * Math.sin(t * 0.93);
    head.rotation.x = 0.014 * Math.sin(t * 1.74);
    head.rotation.y = 0.065 * Math.sin(t * 0.73);
    eyes.scale.y = open;
    eyes.position.z = 0.005 * (1 - open);
    eyes.visible = open > 0.25;
    closed.visible = !eyes.visible;
    tail.rotation.z = 0.081 * Math.sin(t * 1.38);
    tail.rotation.y = 0.092 * Math.cos(t * 0.85);
  }
  update();
  return { root, update, dispose };
}
export function createLunis(THREE) {
  const { root, nodes, dispose } = instance(THREE, "lunis", () => lunisShape(THREE));
  const { chest, head, eyes, leftEar, rightEar } = nodes;
  root.name = "Lunis";
  function update(timeSeconds = 0) {
    const t = timeSeconds,
      breath = Math.sin(t * 2.04),
      open = blink(t, 4.16, 2.95);
    chest.position.y = 0.49 + 0.006 * breath;
    head.position.y = 1.03 + 0.008 * breath;
    head.rotation.z = 0.047 * Math.sin(t * 0.89 + 0.4);
    head.rotation.y = 0.065 * Math.sin(t * 0.62 + 0.2);
    head.rotation.x = -0.049 + 0.032 * Math.sin(t * 1.72);
    leftEar.rotation.z = 0.33 + 0.066 * Math.sin(t * 1.62);
    leftEar.rotation.x = -0.101 + 0.049 * Math.sin(t * 2.19);
    rightEar.rotation.z = -0.21 + 0.055 * Math.sin(t * 1.74 + 3.1);
    rightEar.rotation.x = -0.126 + 0.052 * Math.sin(t * 1.98 + 1.04);
    eyes.scale.y = open;
  }
  update();
  return { root, update, dispose };
}
