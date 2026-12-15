// Offline turntable models. The front of every product faces +Z.
// All geometry, knit maps and stamp artwork are generated locally.
export function accessories(T, sku, color, kit) {
  const root = new T.Group();
  const { PI, cos, sin, abs, sqrt, pow } = Math;
  const tau = PI * 2;
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const material = (color, roughness = .76, metalness = 0, extra = {}) =>
    new T.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const dark = material(0x121419), graphite = material(0x2a2c34, .49, .16);
  function mesh(geometry, paint, x = 0, y = 0, z = 0, parent = root) {
    const object = new T.Mesh(geometry, paint);
    object.position.set(x, y, z);
    parent.add(object);
    return object;
  }
  function texture(draw, width = 512, height = width) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    draw(canvas.getContext("2d"), width, height);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  function ink(map) {
    return new T.MeshBasicMaterial({ map, transparent: true, alphaTest: .09, depthWrite: false, toneMapped: false });
  }
  function patch(nx, ny, point, paint) {
    const xyz = [], uv = [], indices = [];
    for (let j = 0; j <= ny; ++j) {
      for (let i = 0; i <= nx; ++i) {
        const u = i / nx, v = j / ny;
        const p = point(u, v);
        xyz.push(p.x, p.y, p.z);
        uv.push(u, v);
        if (i && j) {
          const d = j * (nx + 1) + i, a = d - nx - 2;
          indices.push(a, a + 1, d, a, d, d - 1);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return mesh(g, paint);
  }
  function tube(points, r, paint, closed = false) {
    const path = new T.CatmullRomCurve3(points, closed);
    return mesh(new T.TubeGeometry(path, Math.max(16, points.length * 2), r, 8, closed), paint);
  }
  function strand(f, r, paint, n = 36, closed = false) {
    return tube(Array.from({ length: n + (closed ? 0 : 1) }, (_, i) => f(i / n)), r, paint, closed);
  }
  function torus(r, wire, paint, x, y, z, ry = 0, parent = root) {
    const o = mesh(new T.TorusGeometry(r, wire, 12, 64), paint, x, y, z, parent);
    o.rotation.y = ry;
    return o;
  }
  function roundPath(path, x, y, w, h, radius) {
    const l = x - w / 2, b = y - h / 2, r = l + w, t = b + h, a = radius;
    path.moveTo(l + a, b);
    path.lineTo(r - a, b);
    path.absarc(r - a, b + a, a, -PI / 2, 0);
    path.lineTo(r, t - a);
    path.absarc(r - a, t - a, a, 0, PI / 2);
    path.lineTo(l + a, t);
    path.absarc(l + a, t - a, a, PI / 2, PI);
    path.lineTo(l, b + a);
    path.absarc(l + a, b + a, a, PI, 1.5 * PI);
    path.closePath();
    return path;
  }
  function plate(w, h, depth, radius, bevel, paint, x, y, z, holes = []) {
    const shape = roundPath(new T.Shape(), 0, 0, w, h, radius);
    for (const aperture of holes) shape.holes.push(roundPath(new T.Path(), ...aperture));
    return mesh(new T.ExtrudeGeometry(shape, {
      depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
      bevelSegments: 4, curveSegments: 10, steps: 1,
    }), paint, x, y, z - depth / 2);
  }
  function lathe(profile, paint, x = 0, y = 0, z = 0, parent = root) {
    return mesh(new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), 80), paint, x, y, z, parent);
  }
  const blackInk = "#100f18";
  function badge(ctx) {
    // Small embroidered Nova head on the cap back and watch cap cuff.
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.fillStyle = blackInk;
    ctx.strokeStyle = "#39333a";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(61, 390);
    ctx.quadraticCurveTo(56, 99, 254, 93);
    ctx.quadraticCurveTo(455, 94, 457, 405);
    ctx.quadraticCurveTo(266, 530, 61, 390);
    ctx.fill();
    ctx.stroke();
    for (const x of [92, 418]) {
      ctx.fillStyle = "#ec332c";
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.quadraticCurveTo(x - 56, 148, x, 161);
      ctx.quadraticCurveTo(x + 62, 158, x, 32);
      ctx.fill();
    }
    ctx.fillStyle = "#ffd3a0";
    ctx.beginPath();
    ctx.moveTo(109, 272);
    ctx.quadraticCurveTo(211, 260, 291, 185);
    ctx.quadraticCurveTo(331, 250, 403, 267);
    ctx.bezierCurveTo(447, 487, 61, 484, 109, 272);
    ctx.fill();
    for (const x of [188, 320]) {
      ctx.fillStyle = blackInk;
      ctx.beginPath(); ctx.ellipse(x, 314, 21, 31, 0, 0, tau); ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(x - 6, 302, 8, 0, tau); ctx.fill();
    }
    ctx.strokeStyle = blackInk;
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(211, 362); ctx.quadraticCurveTo(255, 397, 296, 361); ctx.stroke();
    ctx.fillStyle = "#e82a2d";
    for (const x of [334, 406]) {
      ctx.beginPath(); ctx.ellipse(x, 178, 39, 32, 0, 0, tau); ctx.fill();
    }
  }
  function headwear(isBeanie) {
    const base = new T.Color(color);
    const shade = ratio => base.clone().multiplyScalar(ratio);
    const knit = texture((c, w, h) => {
      c.fillStyle = "#838383";
      c.fillRect(0, 0, w, h);
      for (let i = -2; i < w + 20; i += 16) {
        c.strokeStyle = "#454545"; c.lineWidth = 5;
        c.beginPath(); c.moveTo(i, 0); c.lineTo(i, h); c.stroke();
        for (let j = -4; j < h + 20; j += 12) {
          c.strokeStyle = "#cecece"; c.lineWidth = 3;
          c.beginPath(); c.moveTo(i + 4, j); c.lineTo(i + 8, j + 7); c.lineTo(i + 13, j); c.stroke();
        }
      }
    }, 256, 256);
    knit.colorSpace = T.NoColorSpace;
    knit.wrapS = knit.wrapT = T.RepeatWrapping;
    knit.repeat.set(isBeanie ? 8 : 18, isBeanie ? 3 : 6);
    const fabric = material(base, .88, 0, { bumpMap: knit, bumpScale: isBeanie ? .009 : .0028, side: T.DoubleSide });
    const piping = material(shade(.64));
    const thread = material(shade(1.35));
    // Leave a real, curved opening at the nape for the adjustable strap.
    const edge = a => isBeanie ? .33 : .022 + .322 * sqrt(Math.max(0, 1 - pow((PI - abs(a)) / .466, 2)));
    const height = isBeanie ? 2.08 : 1.38;
    function surface(angle, y, offset = 0) {
      const f = Math.min(.999998, Math.max(0, (y - (isBeanie ? .5 : 0)) / (height - (isBeanie ? .5 : 0))));
      let r = pow(1 - pow(f, isBeanie ? 2.74 : 2.48), 1 / 2.23);
      const seam = Math.exp(-pow(18 * sin(3 * angle), 2));
      if (isBeanie) {
        r *= .952 + .006 * sin(128 * angle) + .0024 * sin(angle * 7);
        r -= .016 * seam * f;
      } else {
        r *= .979 + .011 * sin(3 * angle) ** 2 - seam * .009;
      }
      r += offset;
      return V(sin(angle) * r, y, cos(angle) * r * (isBeanie ? .95 : 1.08));
    }
    const at = (a, v, offset = 0) => surface(a, edge(a) + (height - edge(a)) * sin(v * PI / 2), offset);
    patch(isBeanie ? 512 : 192, 42, (u, v) => at(tau * u - PI, v), fabric);
    for (let i = -3; i < 3; ++i) {
      const angle = i * PI / 3;
      strand(v => at(angle, v, .001), isBeanie ? .006 : .008, piping);
      if (isBeanie) continue;
      for (const sign of [1, -1]) strand(v => at(angle + sign * .021, v, .002), .0028, thread);
      const a = angle + PI / 6;
      const p = surface(a, .993, .002), q = surface(a, .993, .008);
      const eye = mesh(new T.CircleGeometry(.036, 24), dark, p.x, p.y, p.z);
      const rim = torus(.034, .009, thread, q.x, q.y, q.z);
      for (const obj of [eye, rim]) obj.lookAt(q.clone().add(V(sin(a), .74, cos(a))));
    }
    const badgePaint = ink(texture(badge));
    const crest = ink(kit.logo);
    const width = isBeanie ? .70 : .868, y0 = isBeanie ? .676 : .133;
    patch(52, 35, (u, v) => {
      const y = y0 + v * width;
      const phi = Math.asin((u - .5) * width / surface(PI / 2, y).x);
      return surface(phi, y, isBeanie ? .017 : .012);
    }, crest);
    if (isBeanie) {
      const cuff = (a, v) => {
        const r = .98 + .0075 * cos(128 * a) + .019 * sin(v * PI);
        return V(r * sin(a), v * .62 + .008 * sin(3 * a), .95 * r * cos(a));
      };
      const rib = fabric.clone();
      rib.bumpMap = knit.clone();
      rib.bumpMap.repeat.y = 1.4;
      patch(512, 30, (u, v) => cuff(u * tau, v), rib);
      for (const y of [0, 1]) strand(u => cuff(u * tau, y), .021, thread, 96, true);
      patch(36, 22, (u, v) => {
        const a = .83 + .318 * (u - .5);
        return cuff(a, .225 + .525 * v).add(V(sin(a), 0, cos(a)).multiplyScalar(.009));
      }, badgePaint);
      return;
    }
    strand(u => at((u - .5) * tau, 0), .023, piping, 192, true);
    const top = mesh(new T.SphereGeometry(.097, 32, 16), fabric, 0, height + .011, 0);
    top.scale.y = .52;
    patch(32, 24, (u, v) => surface(-2.34 + (u - .5) * .35, .24 + .34 * v, .013), badgePaint);
    patch(60, 8, (u, v) => surface(PI + (u - .5) * 1.07, .04 + v * .142, -.012), fabric);
    for (const h of [.044, .18]) strand(t => surface(PI + (t - .5) * 1.07, h, -.009), .009, thread);
    // A curved, bound visor with a tapered heel and parallel stitch rows.
    function bill(u, v, lift = 0) {
      const l = 2 * u - 1, x = l * (.882 + .03 * sin(PI * v) - .049 * v ** 5);
      const rootZ = 1.05 * sqrt(1 - (x / .986) ** 2) - .028;
      const endZ = 1.883 - .308 * l ** 2 - .2 * l ** 6;
      const y = .043 - v * .135 - l * l * (.029 + .182 * v);
      return V(x, y + lift, rootZ * (1 - v) + endZ * v);
    }
    patch(80, 20, (u, v) => bill(u, v, .017), fabric);
    patch(80, 20, (u, v) => bill(u, v, -.018), fabric);
    strand(t => bill(t, 1), .023, piping, 80);
    for (const side of [0, 1]) strand(t => bill(side, t), .021, piping);
    for (let i = 0; i < 6; i++) strand(t => bill(t, .94 - .068 * i, .02), .0029, thread, 72);
  }
  function legacyPrint(rocket) {
    // The two older products have their own marks in case.png and stationery.png.
    return texture(c => {
      c.strokeStyle = c.fillStyle = "#00DFDF";
      c.lineWidth = rocket ? 18 : 11;
      c.lineJoin = "round";
      c.lineCap = "round";
      c.beginPath();
      c.arc(256, 187, 142, -.55, 1.66 * PI);
      c.stroke();
      c.beginPath();
      if (rocket) {
        c.moveTo(111, 332);
        for (const [x, y] of [[207, 204], [180, 179], [406, 34], [258, 262], [231, 234], [111, 332]]) c.lineTo(x, y);
        c.fill();
        c.globalCompositeOperation = "destination-out";
        c.beginPath(); c.moveTo(214, 188); c.lineTo(365, 75); c.lineTo(248, 226); c.closePath(); c.fill();
        c.globalCompositeOperation = "source-over";
      } else {
        c.moveTo(149, 274);
        for (const [x, y] of [[220, 207], [173, 176], [235, 163], [250, 106],
          [279, 157], [418, 82], [303, 195], [318, 251], [259, 223], [149, 274]]) c.lineTo(x, y);
        c.stroke();
      }
      c.textAlign = "center";
      c.font = "900 135px Arial, sans-serif";
      c.fillText("NOVA", 256, 469, 460);
    });
  }
  function printFace(map, size, x, y, z) {
    return mesh(new T.PlaneGeometry(size, size), ink(map), x, y, z);
  }
  function phoneCase() {
    const shell = material(0x202126, .54, .09);
    const rim = material(0x14151a, .4, .15);
    const hole = [-.309, .996, .65, .652, .177];
    // Open lens aperture, raised lip, hollow interior and shock-absorbing bumper.
    plate(1.34, 2.72, .031, .228, .038, shell, 0, 0, .058, [hole]);
    plate(1.388, 2.766, .137, .258, .025, rim, 0, 0, -.032, [[0, 0, 1.30, 2.678, .21]]);
    plate(1.362, 2.742, .015, .243, .023, graphite, 0, 0, -.113, [[0, 0, 1.268, 2.648, .203]]);
    plate(.659, .661, .027, .166, .015, rim, hole[0], hole[1], .122, [[0, 0, .582, .584, .135]]);
    printFace(legacyPrint(true), .99, 0, -.068, .113);
    for (const [side, y, length] of [[-1, .301, .326], [1, .592, .204], [1, .31, .204]]) {
      plate(.032, length, .063, .016, .009, graphite, side * .718, y, -.019);
    }
    const port = plate(.257, .065, .002, .028, .004, dark, 0, -1.410, -.024);
    port.rotation.x = PI / 2;
    for (const sign of [-1, 1]) for (let i = 0; i < 5; ++i) {
      mesh(new T.CircleGeometry(.017, 16), dark, sign * (.219 + i * .062), -1.410, -.022).rotation.x = PI / 2;
    }
  }
  function stationery() {
    const leather = material(0x1a1a1f, .7), wire = material(0x2a292b, .26, .45);
    const paper = material(0xfff8e7), edges = material(0xd7c9b1);
    const notebookMark = legacyPrint(false);
    function pad(x, y, z, w, h, r) {
      for (const sign of [-1, 1]) plate(w, h, .019, r, .006, leather, x, y, z + sign * .055);
      plate(w - .035, h - .035, .08, r, .005, paper, x, y, z);
      for (let i = -2; i <= 2; ++i) plate(w - .026, h - .026, .002, r, .002, edges, x, y, z + .017 * i);
      printFace(notebookMark, w * .623, x - .015, y + .046, z + .073);
    }
    pad(-.773, .208, 0, 1.56, 2.002, .02);
    for (let i = 0; i < 20; ++i) {
      for (const d of [0, .019]) {
        torus(.087, .011, wire, -1.544, -.717 + i * .095 + d, 0).rotation.x = PI / 2;
      }
    }
    pad(.169, -.92, .20, .806, 1.162, .067);
    plate(.046, 1.168, .14, .017, .008, wire, .444, -.924, .198);
    const printedPen = texture(c => {
      c.fillStyle = "#00dfdf";
      c.textAlign = "center";
      c.font = "bold 97px sans-serif";
      c.fillText("NOVA", 256, 100);
    }, 512, 128);
    for (const x of [.26, .464]) {
      const pen = [[0, 0], [.012, .015], [.038, .166], [.038, 1.149], [.028, 1.174],
        [.021, 1.174], [.021, 1.237], [.016, 1.244], [0, 1.244]];
      lathe(pen, graphite, x, -.19, .031);
      tube([V(x, .978, .036), V(x - .046, .936, .057), V(x - .051, .651, .057)], .011, wire);
      const decal = mesh(new T.PlaneGeometry(.292, .073), ink(printedPen), x, .37, .07);
      decal.rotation.z = PI / 2;
    }
    for (const [y, h] of [[.285, 1.46], [-.865, .696]]) {
      plate(.726, h, .017, .017, .006, paper, 1.047, y, -.012);
      printFace(notebookMark, .297, 1.047, y + h * .5 - .228, .004);
      if (h < 1) continue;
      for (let i = 0; i < 12; ++i) mesh(new T.BoxGeometry(.579, .004, .002), edges, 1.047, .51 - i * .074, .004);
    }
  }
  function lantern() {
    const bronze = material(0x93603e, .33, .57);
    const brass = material(0xd59951, .28, .48);
    const shadow = material(0x422819, .6, .28);
    const side = material(0x825739, .34, .48);
    const trim = (r, tube, y, paint = brass) => {
      torus(r, tube, paint, 0, y, 0).rotation.x = PI / 2;
    };
    lathe([[0, 0], [.481, 0], [.508, .04], [.499, .08], [.447, .101], [.409, .264],
      [.388, .28], [.35, .3], [.31, .36], [.31, .45], [0, .45]], bronze);
    trim(.494, .024, .057);
    trim(.415, .016, .251);
    trim(.357, .042, .355, shadow);
    trim(.352, .017, .394);
    // Fresnel shading keeps the light centered in the curved amber chimney
    // as the product turns. The glass itself is opaque for reproducible exports.
    const glass = new T.ShaderMaterial({
      vertexShader: `
        varying vec3 norm;
        varying vec2 coord;
        void main() {
          norm = normalMatrix * normal;
          coord = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec3 norm;
        varying vec2 coord;
        void main() {
          vec3 n = normalize(norm);
          float d = clamp(abs(n.z)*sin(coord.y*3.14159), 0., 1.);
          vec3 core = mix(vec3(.44,.083,.009), vec3(1.,.46,.035), smoothstep(.0,.52,d));
          vec3 lamp = mix(core, vec3(1.,.91,.58), smoothstep(.48,.97,d));
          float shine = pow(max(0.,sin(6.*n.x-.6)),54.) * smoothstep(.3,1.,d+.21);
          gl_FragColor=vec4(lamp+vec3(.65,.59,.43)*shine,1.);
          #include <colorspace_fragment>
        }`,
    });
    const radiusAt = t => .34 + .045 * sin(t * PI) - .043 * t;
    lathe(Array.from({ length: 33 }, (_, i) => [radiusAt(i / 32), .371 + 1.135 * i / 32]), glass);
    for (const sign of [-1, 1]) {
      const p = (x, y, z) => V(x * sign, y, z);
      tube([p(.35, .32, 0), p(.501, .355, 0), p(.54, .536, 0),
        p(.425, 1.461, 0), p(.39, 1.643, 0), p(.28, 1.65, 0)], .047, bronze);
      for (const dir of [-1, 1]) {
        strand(t => {
          const a = dir * (2 * t - 1) * .95;
          return p(sin(a) * (radiusAt(t) + .03), .408 + t * 1.067, sign * cos(a) * (radiusAt(t) + .03));
        }, .014, side, 22);
      }
    }
    lathe([[0, 1.444], [.31, 1.444], [.338, 1.505], [.39, 1.511], [.426, 1.531],
      [.405, 1.568], [.324, 1.588], [.312, 1.706], [.258, 1.714], [.25, 1.884],
      [.32, 1.902], [.32, 1.93], [.243, 1.958], [.124, 2.034], [.087, 2.08], [0, 2.08]], bronze);
    trim(.385, .025, 1.536);
    trim(.311, .018, 1.666, shadow);
    trim(.264, .012, 1.715);
    trim(.317, .024, 1.9);
    trim(.111, .021, 2.038);
    for (let i = 0; i < 14; ++i) {
      const angle = tau * i / 14;
      const o = mesh(new T.CircleGeometry(.039, 16), dark, sin(angle) * .259, 1.794, cos(angle) * .259);
      o.rotation.y = angle;
    }
    torus(.165, .031, bronze, 0, 2.173, 0);
    // Chain, split ring, swivel clasp and engraved side medallion.
    const clasp = new T.Group();
    root.add(clasp);
    clasp.position.set(.604, 1.786, -.047);
    clasp.rotation.order = "ZYX";
    clasp.rotation.z = .904;
    clasp.rotation.y = .784;
    torus(.534, .039, bronze, 0, 0, 0, 0, clasp);
    torus(.535, .018, brass, 0, 0, .048, 0, clasp);
    torus(.099, .036, bronze, 0, -.564, 0, 1.57, clasp);
    lathe([[0, -.907], [.144, -.89], [.083, -.747], [.088, -.668], [.049, -.641], [0, -.641]], side, 0, 0, 0, clasp);
    const loop = torus(.216, .045, bronze, 0, -1.157, 0, 1.57, clasp);
    loop.scale.y = 1.44;
    for (let i = 0; i < 5; ++i) {
      const o = torus(.079, .023, bronze, .175 + i * .127, 2.092 - i * .15, .139 + i * .036);
      o.scale.x = 1.48;
      o.rotation.order = "ZXY";
      o.rotation.z = -.872;
      o.rotation.x = i % 2 ? 1.11 : -.175;
    }
    const mx = .74, my = 1.083;
    torus(.076, .019, brass, mx, my + .315, .286, .657);
    const disk = mesh(new T.CylinderGeometry(.34, .34, .052, 64), brass, mx, my, .296);
    disk.rotation.x = PI / 2;
    torus(.33, .012, bronze, mx, my, .321);
    function star(c, r) {
      c.fillStyle = "#382013";
      c.beginPath();
      for (let i = 0; i < 16; ++i) {
        const a = tau * i / 16, length = i % 2 ? .23 * r : i % 4 ? .75 * r : r;
        c.lineTo(256 + length * cos(a), 256 + length * sin(a));
      }
      c.fill();
    }
    const mark = texture(c => star(c, 235));
    for (const sign of [-1, 1]) {
      printFace(mark, .256, 0, .671, sign * .403).rotation.y = sign < 0 ? PI : 0;
    }
    const stamp = texture(c => {
      star(c, 119);
      c.textAlign = "center";
      c.font = "600 46px sans-serif";
      for (const [word, dir, step] of [["NOVA", 1, .328], ["TUTORING", -1, .275]]) {
        Array.from(word).forEach((ch, i) => {
          c.save();
          c.translate(256, 256);
          c.rotate(dir * step * (i - (word.length - 1) / 2));
          c.fillText(ch, 0, -dir * 179 + 15);
          c.restore();
        });
      }
    });
    printFace(stamp, .619, mx, my, .326);
  }
  switch (sku) {
    case "hat": headwear(false); break;
    case "beanie_nova": headwear(true); break;
    case "phone_case": phoneCase(); break;
    case "stationery_set": stationery(); break;
    case "lantern_keychain": lantern(); break;
    default: throw Error("Unsupported accessory " + sku);
  }
  return root;
}
