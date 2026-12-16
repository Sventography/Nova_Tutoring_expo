// Meshes for the shop turntable renderer. Axes are +Z towards the camera, Y up.
// The front and back of each garment share the same cut, with a separate
// printed panel for the front. Angles are in radians.
const { PI, sin, cos, asin, pow, abs, max, min, exp } = Math;
const mix = (x, y, t) => x + (y - x) * t;
function smooth(a, b, t) {
  const p = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return p * p * (3 - 2 * p);
}
const bell = (x, w) => exp(-(x * x) / (w * w));

function sewingKit(T, hex) {
  const group = new T.Group();
  const material = (color, finish = {}) => new T.MeshStandardMaterial({
    color, side: T.DoubleSide, roughness: .94, ...finish,
  });
  const base = new T.Color(hex);
  const cloth = (gain = 1, finish = {}) => material(base.clone().multiplyScalar(gain), finish);
  const fabric = cloth(1, { vertexColors: true });
  const topstitch = cloth(1.25);
  const welt = cloth(.73);
  const lining = cloth(.25);
  const steel = material(0xc5ced5, { roughness: .43, metalness: .38 });
  const cord = cloth(.88);
  function mesh(geometry, mat) {
    const part = new T.Mesh(geometry, mat);
    group.add(part);
    return part;
  }
  function panel(mat, nx, ny, point, uv) {
    const positions = [], colors = [], tex = [], indices = [];
    for (let j = 0; j <= ny; ++j) {
      for (let i = 0; i <= nx; ++i) {
        const u = i / nx, v = j / ny;
        const [x, y, z, k = 1] = point(u, v);
        positions.push(x, y, z);
        if (mat.vertexColors) colors.push(k, k, k);
        if (uv) tex.push(...uv(u, v, x, y, z));
        if (i < nx && j < ny) {
          const a = i + j * (nx + 1), b = a + nx + 1;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
    if (mat.vertexColors) geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    if (uv) geometry.setAttribute("uv", new T.Float32BufferAttribute(tex, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return mesh(geometry, mat);
  }
  function line(mat, radius, points, steps = 32) {
    const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], p[1], p[2])));
    return mesh(new T.TubeGeometry(curve, steps, radius, 6), mat);
  }
  function stitch(mat, size, path, steps = 36) {
    return line(mat, size, Array.from({length: steps + 1}, (_, i) => path(i / steps)), steps);
  }
  function eyelet(x, y, z) {
    mesh(new T.CircleGeometry(.024, 16), lining).position.set(x, y, z);
    mesh(new T.TorusGeometry(.023, .005, 6, 16), steel).position.set(x, y, z + .002);
  }
  // Draw the ink directly onto the cloth texture. Standard material shading
  // then makes the print follow wrinkles without any suspended planar decal.
  function printed(logo, width, height, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const c = canvas.getContext("2d");
    c.fillStyle = base.getStyle();
    c.fillRect(0, 0, width, height);
    draw(c, logo.image);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return material(0xffffff, { vertexColors: true, map });
  }
  return { group, material, cloth, fabric, topstitch, welt, lining, steel,
    cord, mesh, panel, line, stitch, eyelet, printed };
}

function top(T, sku, color, kit) {
  const S = sewingKit(T, color);
  const hood = sku === "hoodie_nova";
  const tee = sku === "tee_nova_glow";
  const hem = hood ? .18 : .04;
  const printSize = tee ? 1.03 : hood ? .86 : .94;
  const printY = hood ? 1.51 : 1.36;
  const front = S.printed(tee ? kit.logo : kit.print, 960, 1200, (c, mark) => {
    const w = printSize * 480;
    c.drawImage(mark, 480 - w / 2, (2.5 - printY) * 480 - w / 2, w, w);
  });
  const neck = t => smooth(.875, 1, t);
  const radius = t => {
    const bottom = hood ? .743 + .078 * smooth(.05, .118, t) : .835;
    const cut = bottom + .025 * sin(PI * t) + .035 * smooth(.48, .91, t)
      - .035 * bell(t - .51, .22);
    return mix(cut, hood ? .405 : .353, neck(t));
  };
  // Cloth drag lines radiate from the armpits and the side seams. The low
  // frequency lateral bend avoids making the body look like a rigid tube.
  function torso(a, t) {
    const f = cos(a), s = sin(a), side = abs(s);
    const band = smooth(hem - .008, hem + .04, t * 2.4);
    const shoulder = neck(t);
    const neckDrop = smooth(.66, 1, t) * (f > 0 ? (hood ? .20 : .27) : .058) * f * f;
    const y = 2.40 * t - neckDrop + (.009 * sin(4 * a + .8) + .014 * s) * (1 - shoulder);
    const drape = .014 * sin(12 * a + t * 3) + .009 * sin(19 * a - t * 2)
      + .012 * sin(8 * a - t * 1.9);
    const ripple = .026 * sin(43 * t - 12 * side + 3 * s) * bell(t - .31 + .13 * side, .13)
      + .026 * sin(40 * t - 15 * side) * bell(t - .40 - .27 * side, .09)
      + .017 * sin(54 * t + 6 * s) * bell(t - .115, .046);
    const wave = (ripple + drape * (.52 + .52 * side)) * band * (1 - shoulder);
    const x = s * radius(t) + .67 * wave * s * side;
    const z = f * (mix(.31 + (hood ? .042 : 0) + .033 * sin(PI * t), .287, shoulder)
      * (1 + .27 * s * s) + wave - (1 - band) * .012);
    const shade = (1 - .37 * pow(side, 10) * bell(t - .68, .3))
      * (1 - .29 * (1 - band)) * (1 - .25 * shoulder)
      * (1 + 2.85 * wave);
    return [x, y, z, shade];
  }
  for (const back of [false, true]) {
    S.panel(back ? S.fabric : front, 52, 56,
      (u, t) => torso(PI * (u - .5 + Number(back)), t),
      back ? null : (_, __, x, y) => [.5 + x / 2, y / 2.5]);
  }
  // A darker inner layer is visible through the opening at oblique angles.
  S.panel(S.lining, 48, 8, (u, v) => {
    const [x, y, z] = torso(u * 2 * PI, v * .14 + .86);
    return [x * .95, y - .018, z * .95];
  });
  for (const y of [.01, hem, hem + .018]) {
    S.stitch(y === hem ? S.welt : S.topstitch, y === hem ? .008 : .0037,
      u => torso(u * 2 * PI, y / 2.4), 56);
  }
  if (hood) {
    // Ribbing follows the elastic, leaving the main fleece smooth.
    S.panel(S.fabric, 296, 1, (u, v) => {
      const [x, y, z] = torso(u * PI * 2, .073 * v);
      return [x * 1.006, y, z * 1.014, .7 + .075 * cos(296 * PI * u)];
    });
  } else {
    const collar = S.cloth(.75, { vertexColors: true });
    const knit = (u, v) => {
      const a = u * PI * 2;
      const [x, y, z] = torso(a, 1 - (.026 + .024 * cos(a) ** 2) * (1 - v));
      const relief = .006 + .009 * sin(PI * v);
      return [x + sin(a) * relief, y + .009, z + cos(a) * relief, .88 + .17 * v];
    };
    S.panel(collar, 72, 5, knit);
    for (const edge of [0,1]) S.stitch(S.topstitch, .007, u => knit(u, edge), 64);
  }
  for (const sign of [-1, 1]) {
    const cuff = tee ? .902 : .897;
    function arm(a, t) {
      const s = sin(a), f = cos(a);
      const k = smooth(0, .13, t);
      const b = smooth(cuff - .047, cuff + .015, t);
      const crinkle = (tee ? .004 : .012) * sin(t * 43 + 1.9 * f + 2 * s) * bell(t - .61, .142)
        + .011 * sin(13 * a + sign * 3 * t) + .013 * cos(7 * a - 2 * t);
      const swell = crinkle * (1 - b) * k;
      const half = tee ? mix(.339, .241, t)
        : .288 - .101 * t + .027 * sin(PI * t) - (hood ? .045 : .014) * b;
      const radius = (half + swell) * (.74 + .26 * k);
      const slope = tee ? .735 : .195 + .355 * exp(-5*t) - .09*t;
      const x = (tee ? .516 + .714 * t : .564 + .321 * t + .365 * (1 - exp(-5*t)) + .086 * sin(PI*t))
        + radius * s * cos(slope);
      const y = (tee ? 2.033 - .632 * t : 2.119 - 2.181 * t)
        + radius * s * sin(slope) + .009 * (1 - k);
      const z = (.303 - .106 * t + swell - (hood ? .044 : 0) * b) * f * (.54 + .46 * k)
        + .056 * t * t;
      return [sign * x, y, z, (1 - .44 * max(0, -s)) * (1 - .23 * b) * (1 + swell * 3)];
    }
    S.panel(S.fabric, 40, tee ? 22 : 52, (u, v) => arm(u * 2 * PI, v));
    S.panel(S.lining, 40, 1, (u, v) => {
      const [x,y,z] = arm(u * 2 * PI, 1 - v * .08);
      return [x - sign * sin(u * PI * 2) * .01, y + .003, z - cos(u * PI * 2) * .01];
    });
    for (const t of [cuff, cuff + .016, .998]) {
      S.stitch(t === cuff ? S.welt : S.topstitch, t === cuff ? .007 : .004,
        u => arm(u * PI * 2, t));
    }
    S.stitch(S.welt, .005, t => arm(-PI / 2, t));
  }
  if (hood) {
    // Kangaroo pocket. Its side openings have a second stitched binding.
    const pocket = (u, v) => {
      const x = (u * 2 - 1) * (.624 + .032 * smooth(0, .23, v) - .263 * smooth(.23, 1.16, v));
      const y = .203 + .685 * v;
      const z = torso(asin(x / radius(y / 2.4)), y / 2.4)[2];
      const lift = .027 + .017 * sin(u * PI) * sin(v * PI) + .007 * sin(18 * u + 2 * v);
      return [x, y, z + lift, .94 + .06 * sin(PI * v)];
    };
    S.panel(S.fabric, 34, 18, pocket);
    for (const side of [0, 1]) {
      S.stitch(S.welt, .008, v => pocket(side, v));
      S.stitch(S.topstitch, .004, v => pocket(side ? .974 : .026, v));
      S.stitch(S.welt, .007, u => pocket(u, side));
      S.stitch(S.topstitch, .0033, u => pocket(u, side ? .967 : .033));
    }
    hoodAndCords(T, S);
  }
  return S.group;
}

function hoodAndCords(T, S) {
  // The opening rolls back into a broad crown and closes at the nape.
  function hood(a, t, inset = 0) {
    const s = sin(a), c = cos(a);
    const peak = sin(t * PI * .5);
    const close = cos(max(0, t - .54) * PI / .92);
    const cheek = .53 - .21 * (1 - smooth(.01, .47, t)) * max(0,-c)
      + .038 * sin(t * PI) - .068 * c;
    const wrinkle = .016 * sin(8 * a + 3 * t) * sin(t * PI) + .009 * sin(15 * a + t);
    const x = s * (cheek + wrinkle - inset) * close;
    const y = 2.643 + ((.305 + .323 * peak + wrinkle - inset) * c
      - .237 * (1 - peak) - .046 * s * s * peak + .087 * s * s * (1 - peak)) * close;
    const z = .402 - .938 * sin(t * PI / 2)
      + close * (.053 * c - .14 * s * s + .051 * cos(2 * a)) * (1 - peak) + inset;
    return [x, y, z, .91 + .10 * c + wrinkle * 3];
  }
  S.panel(S.fabric, 60, 30, (u, v) => hood(u * PI * 2, v));
  S.panel(S.lining, 56, 14, (u, v) => hood(u * PI * 2, v, .026));
  S.panel(S.welt, 60, 1, (u, v) => hood(u * PI * 2, 0, .026 * v));
  S.stitch(S.welt, .015, u => hood(2 * PI * u, 0), 64);
  S.stitch(S.topstitch, .006, u => hood(2 * PI * u, .034), 64);
  S.stitch(S.welt, .008, t => hood(0, t));
  S.stitch(S.welt, .006, t => hood(PI, t));
  for (const sign of [-1, 1]) {
    const tip = sign < 0 ? 1.724 : 1.815;
    S.stitch(S.topstitch, .003, t => hood(sign * .036, t));
    S.eyelet(sign * .115, 2.145, .401);
    S.line(S.cord, .0145, [
      [sign * .115, 2.145, .396], [sign * .117, 2.113, .466],
      [sign * .163, 2.03, .481], [sign * .27, 1.978, .463],
      [sign * .37, 1.906, .424], [sign * .407, tip + .056, .402],
      [sign * .416, tip, .395],
    ]);
    const cap = S.mesh(new T.CylinderGeometry(.015, .013, .053, 12), S.steel);
    cap.position.set(sign * .42, tip - .023, .394);
    cap.rotation.z = .10 * sign;
  }
}

function pants(T, sku, color, kit) {
  const S = sewingKit(T, color);
  const jogger = sku === "sweat_bottoms";
  const set = sku === "pajamas";
  const fabric = S.printed(set || jogger ? kit.print : kit.logo, 900, 1800, (c, mark) => {
    if (jogger) {
      // Center the print over the outside seam, below the pocket opening.
      // The side UV spans both leg panels. Compensate for the curved leg.
      c.drawImage(mark, 338, 548, 224, 204);
      return;
    }
    for (let i = 0; i < 5; ++i) for (let j = -1; j < 10; ++j) {
      const x = 90 + 180 * i, y = 90 + j * 180 + (i % 2) * 90;
      const d = set ? 105 : 121;
      c.drawImage(mark, x - d / 2, y - d / 2, d, d);
      if (set) continue;
      c.fillStyle = "#00cedb";
      c.beginPath();
      for (let k = 0; k < 8; ++k) {
        const r = k % 2 ? 4 : 18;
        c.lineTo(x + 76 + sin(k * PI / 4) * r, y + 37 + cos(k * PI / 4) * r * 1.31);
      }
      c.fill();
    }
  });
  for (const sign of [-1, 1]) {
    for (const face of [-1, 1]) {
      function cut(u, t) {
        const join = smooth(.646, .789, t);
        const top = smooth(.801, 1, t);
        const a = PI * u;
        const inner = (.068 + .032 * (1 - t)) * (1 - smooth(0, .65, t));
        const outer = .742 - .127 * t + .059 * bell(t - .765, .145) - .052 * top;
        const frac = mix(.5 - .5 * cos(a), sin(a / 2), join);
        const x = mix(inner, outer, frac);
        const vertical = .013 * sin(7 * a + t * 3 + sign) + .006 * cos(13 * a - t * 4 + face);
        const waist = .024 * cos(43 * x) * bell(t - .934, .068);
        const knee = .023 * sin(t * 42 - a * 1.7) * bell(t - .37, .102);
        const fold = vertical + waist + knee;
        const y = 2.993 * t + .008 * sin(5 * a + sign) * (1 - t);
        const z = (mix(.203 + .022 * t, .319 - .042 * top, join) + fold)
          * mix(sin(a), cos(a / 2), join);
        return [sign * x, y, face * z, (1 - .35 * bell(x, .053)) * (1 + fold * 3)];
      }
      const mat = jogger && sign < 0 ? S.fabric : fabric;
      // Map the all-over print around each leg, including the side seams.
      S.panel(mat, 40, 61, cut, (u, _, x, y) => [
        jogger ? .5 - face * (1 - u) * .5 : (sign * face > 0 ? u * .5 : 1 - u * .5),
        y / 3.02,
      ]);
      // Keep the outer seam below the print, so it cannot cut through the comet.
      const sideSeam = u => {
        if (!jogger || sign < 0) {
          S.stitch(S.welt, .006, v => cut(u, v), 42);
          return;
        }
        S.stitch(S.welt, .006, v => cut(u, v * .593), 25);
        S.stitch(S.welt, .006, v => cut(u, .703 + .297 * v), 13);
      };
      sideSeam(1);
      S.stitch(S.topstitch, .004, u => cut(u, .016));
      if (jogger) {
        sideSeam(.975);
        if (face === 1) {
          S.stitch(S.welt, .008, v => cut(.542 + .365 * v, .927 - .141 * v));
        }
      }
    }
  }
  function elastic(u, t) {
    const a = u * 2 * PI;
    const rib = cos(150 * PI * u) * .0042 + cos(98 * PI * u) * .0035;
    const width = .584 + .023 * (1 - t) + rib;
    const depth = .288 + .026 * (1 - t) + rib;
    return [sin(a) * width, 2.843 + .19 * t, cos(a) * depth, .89 + rib * 16];
  }
  S.panel(S.fabric, 236, 3, elastic);
  for (const v of [.04,.26,.75,.978]) S.stitch(S.welt, .0055, u => elastic(u,v), 64);
  const twill = set ? S.material(0xece7da) : S.cord;
  for (const sign of [-1, 1]) {
    S.eyelet(sign * .058, 2.942, .331);
    S.line(twill, .017, [
      [sign * .058, 2.942, .332], [0, 2.902, .373],
      [sign * .114, 2.921, .379], [sign * .173, 2.893, .372],
      [sign * .098, 2.865, .389], [0, 2.899, .401],
      [sign * .056, 2.799, .386], [sign * .082, 2.673 + .035 * sign, .374],
    ]);
  }
  return S.group;
}

export function garments(T, sku, color, kit) {
  if (sku === "hoodie_nova" || sku === "tee_nova_glow") return top(T, sku, color, kit);
  if (!["pajamas", "pajama_bottoms", "sweat_bottoms"].includes(sku)) {
    throw new Error("Missing garment model for " + sku);
  }
  const bottoms = pants(T, sku, color, kit);
  if (sku !== "pajamas") return bottoms;
  const shirt = top(T, sku, color, kit);
  const pair = new T.Group();
  shirt.scale.setScalar(.867);
  shirt.position.set(-.627, 1.466, -.392);
  bottoms.position.set(.749, 0, .38);
  pair.add(shirt, bottoms);
  return pair;
}
