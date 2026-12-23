// Offline 360° takes for the coming-soon plushies. This module has no checkout data.
export function bunnyToys(T, sku, color, kit) {
  const root = new T.Group();
  const { cos, sin, sqrt, pow, PI } = Math;
  const tau = 2 * PI;
  function place(shape, material, x = 0, y = 0, z = 0, parent = root) {
    const mesh = new T.Mesh(shape, material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function canvasTexture(width, height, paint) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    paint(canvas.getContext("2d"), width, height);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  }
  // Short, irregular pile. Seeded once per model so its fibers stay in the
  // same place on every frame, including when the turntable wraps around.
  const fur = canvasTexture(160, 160, (ctx, w, h) => {
    let seed = 1107;
    const rand = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.fillStyle = "#dddddd";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 11400; ++i) {
      const x = rand() * w, y = rand() * h;
      ctx.strokeStyle = rand() < .52 ? "#ffffffad" : "#9d9d9d90";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 1.9 * rand() - .95, y + .8 + rand() * 1.9);
      ctx.stroke();
    }
  });
  fur.wrapS = fur.wrapT = T.RepeatWrapping;
  fur.repeat.set(3, 2);
  const pile = (tone) => new T.MeshLambertMaterial({ color: tone, map: fur });
  const thread = (tone) => new T.MeshLambertMaterial({ color: tone });
  const ink = (map, tint = 0xffffff) => new T.MeshBasicMaterial({
    map, color: tint, transparent: true, alphaTest: .2, depthWrite: false, toneMapped: false,
  });
  const white = sku === "plushie_bunny_white";
  const book = sku === "plushie_bunny_book";
  const felt = pile(white ? 0xf8ebd7 : 0x222028);
  const stitch = thread(white ? 0xc9af93 : 0x100e16);
  const cyan = thread(white ? 0x138ba0 : 0x00c4ce);
  const light = new T.MeshBasicMaterial({ color: 0xfffcf6 });
  const label = (text, size, tint) => canvasTexture(512, 160, c => {
    c.fillStyle = tint; c.textAlign = "center"; c.textBaseline = "middle";
    c.font = '900 ' + size + 'px Arial, sans-serif';
    c.fillText(text, 256, 89, 490);
  });
  function puff(paint, x, y, z, w, h, d, parent = root, segments = 24) {
    const m = place(new T.SphereGeometry(1, segments, Math.round(segments * .67)), paint, x, y, z, parent);
    m.scale.set(w, h, d);
    return m;
  }
  function seam(points, radius, paint, parent = root, closed = false) {
    const spline = new T.CatmullRomCurve3(points, closed);
    const tube = new T.TubeGeometry(spline, Math.max(14, points.length * 2), radius, 5, closed);
    return place(tube, paint, 0, 0, 0, parent);
  }
  function grid(nx, ny, point, paint) {
    const vertices = [], uv = [], index = [];
    for (let j = 0; j <= ny; ++j) {
      for (let i = 0; i <= nx; ++i) {
        const u = i / nx, v = j / ny;
        vertices.push(...point(u, v)); uv.push(u, v);
        if (i && j) {
          const d = (nx + 1) * j + i, a = d - nx - 2;
          index.push(a, a + 1, d, a, d, d - 1);
        }
      }
    }
    const mesh = new T.BufferGeometry();
    mesh.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
    mesh.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    mesh.setIndex(index);
    mesh.computeVertexNormals();
    place(mesh, paint);
  }
  if (sku === "plushie_star") {
    // A continuous soft cushion, with the five rounded points tapering into
    // a plump center instead of a face plate with straight extrusion edges.
    function radius(a) {
      const tip = cos(a * 5);
      return 1 + .163 * tip + .014 * cos(a * 10) - .016 * cos(a * 15);
    }
    function depth(r) { return .413 * sqrt(Math.max(0, 1 - r * r)) * (1 - .14 * r * r); }
    grid(120, 36, (u, v) => {
      const a = -tau * u, s = (v - .5) * PI;
      const r = cos(s), distance = radius(a) * r;
      return [distance * sin(a), distance * cos(a), Math.sign(s) * depth(r)];
    }, felt);
    seam(Array.from({ length: 100 }, (_, i) => {
      const a = tau * i / 100;
      return new T.Vector3(sin(a) * radius(a), cos(a) * radius(a), 0);
    }), .007, stitch, root, true);
    function badge(map, x0, y0, w, h) {
      grid(28, 16, (u, v) => {
        const x = x0 + w * (u - .5), y = y0 + h * (v - .5);
        const r = Math.hypot(x, y) / radius(Math.atan2(x, y));
        return [x, y, depth(r) + .006];
      }, ink(map));
    }
    badge(kit.logo, -.407, .114, .55, .55);
    badge(label("NOVA", 156, "#02d5d6"), .267, .092, .771, .27);
    return root;
  }
  if (!book && !white && sku !== "plushie_bunny_classic") throw Error("Unsupported plush " + sku);

  // Both halves use the same profile for the stuffing, prints and seam.
  // The lower face and belly are fuller than the crown and neck.
  function oval(w, h, d, cy, taper) {
    const span = f => sqrt(Math.max(0, 1 - f * f)) * (1 - taper * f);
    const g = new T.SphereGeometry(1, 52, 34);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; ++i) {
      const f = p.getY(i), extra = 1 - taper * f;
      p.setXYZ(i, p.getX(i) * extra * w, f * h, p.getZ(i) * extra * d);
    }
    g.computeVertexNormals();
    place(g, felt, 0, cy, 0);
    const z = (x, y) => d * sqrt(Math.max(0, span((y - cy) / h) ** 2 - (x / w) ** 2));
    const points = Array.from({ length: 50 }, (_, i) => {
      const a = tau * i / 50, f = sin(a);
      return new T.Vector3(0, cy + f * h, d * cos(a) * (1 - taper * f));
    });
    seam(points, .0033, stitch, root, true);
    return z;
  }
  const belly = oval(.636, .651, .551, .697, .205);
  const head = oval(.721, .626, .588, 1.741, .108);
  const earMaterial = pile(white ? 0xffba9b : 0xe7c49e);
  const eyes = new T.MeshStandardMaterial({ color: 0x0d080a, roughness: .19 });
  const cheek = pile(0xf5b096);
  const toe = pile(white ? 0xf5dfc3 : 0x1a181f);
  for (const sign of [-1, 1]) {
    const ear = new T.Group();
    root.add(ear);
    ear.position.set(sign * .508, 2.49, -.058);
    ear.rotation.z = -.435 * sign;
    ear.rotation.x = -.08;
    const shell = puff(felt, 0, 0, 0, .262, .465, .162, ear, 32);
    const inset = puff(earMaterial, 0, .015, .079, .168, .345, .113, ear, 32);
    for (const part of [shell, inset]) {
      const geo = part.geometry, pos = geo.attributes.position;
      for (let i = 0; i < pos.count; ++i) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        pos.setXYZ(i, x * (1 + y * .25), y, z + .16 * x * x);
      }
      geo.computeVertexNormals();
    }
    const eyeX = sign * .306, eyeY = 1.784;
    const eyeZ = head(eyeX, eyeY);
    const eye = puff(eyes, eyeX, eyeY, eyeZ + .007, .074, .093, .046);
    eye.rotation.y = sign * .377;
    puff(light, eyeX - .016, eyeY + .034, eyeZ + .053 - sign * .004, .015, .018, .010, root, 12);
    if (white) {
      const x = sign * .493, y = 1.597;
      grid(12, 12, (u, v) => {
        const a = (v - .5) * PI, py = y + .107 * sin(a);
        const px = x + .094 * (2 * u - 1) * cos(a);
        return [px, py, head(px, py) + .005];
      }, cheek);
    }
    const smile = [];
    for (let i = 0; i <= 10; ++i) {
      const t = i / 10, x = sign * .156 * t, y = 1.612 - .055 * sin(PI * t) - .016 * t;
      smile.push(new T.Vector3(x, y, head(x, y) + .006));
    }
    seam(smile, .016, white || book ? eyes : cyan);
    const foot = puff(felt, sign * .52, .308, .323, .283, .322, .314);
    foot.rotation.z = -.46 * sign;
    const sole = puff(toe, sign * .554, .311, .553, .223, .264, .099);
    sole.rotation.z = -.43 * sign;
    sole.rotation.y = .22 * sign;
    if (!book) {
      const arm = puff(felt, sign * .716, .858, .011, .173, .382, .182);
      arm.rotation.z = .747 * sign;
      arm.rotation.x = -.13;
    } else {
      const arm = puff(felt, sign * .635, .883, .245, .164, .364, .177);
      arm.rotation.z = .659 * sign;
      arm.rotation.x = -.815;
      puff(felt, sign * .707, .731, .516, .166, .149, .193);
    }
  }
  const nose = puff(cyan, 0, 1.684, .601, .096, .072, .055);
  const pos = nose.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * (1 + pos.getY(i) * .425));
  nose.geometry.computeVertexNormals();
  seam([new T.Vector3(0, 1.66, .608), new T.Vector3(0, 1.635, .59), new T.Vector3(0, 1.61, .583)],
    .014, white || book ? eyes : cyan);
  puff(felt, 0, .331, -.546, .217, .231, .217);
  const patch = (map, direction, width, height, cy, tint) => grid(40, 21, (u, v) => {
    const x = direction * (u - .5) * width, y = cy + (v - .5) * height;
    return [x, y, direction * (belly(x, y) + .005)];
  }, ink(map, tint));
  patch(kit.logo, 1, .578, .578, .81, white ? 0xaaa7ad : 0xffffff);
  if (!book) patch(label("NOVA", 158, white ? "#008b98" : "#11bcc4"), -1, .883, .284, .842);

  if (book) {
    const turquoise = thread(0x0a6771), edge = thread(0x094451);
    const paper = thread(0xf8ddae);
    const title = canvasTexture(512, 356, c => {
      c.textAlign = "center"; c.fillStyle = "#fff0c9";
      c.font = "bold 130px Arial, sans-serif"; c.fillText("Nova", 256, 156, 424);
      c.font = "bold 102px Arial, sans-serif"; c.fillText("Tutoring", 256, 272, 458);
    });
    for (const sign of [-1, 1]) {
      const cover = new T.Group();
      root.add(cover);
      cover.position.set(0, .696, .818);
      cover.rotation.y = sign * .331;
      cover.rotation.z = sign * .262;
      const cx = sign * .327;
      place(new T.BoxGeometry(.632, .608, .081), paper, cx, 0, -.037, cover);
      for (const z of [.015, -.087]) {
        place(new T.BoxGeometry(.672, .604, .028), turquoise, cx, 0, z, cover);
      }
      const line = (x, y) => new T.Vector3(x * sign, y, .03);
      seam([line(.048, .264), line(.614, .264), line(.621, .259), line(.621, -.259),
        line(.614, -.264), line(.048, -.264)], .006, edge, cover);
      if (sign === 1) place(new T.PlaneGeometry(.525, .358), ink(title), .333, 0, .035, cover);
    }
    place(new T.CylinderGeometry(.081, .081, .61, 20), turquoise, 0, .696, .795);
  }
  return root;
}
