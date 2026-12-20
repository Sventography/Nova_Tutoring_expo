// Procedural plush turntables. The pink-cheeked face follows an inflated,
// rounded fabric panel, with the embroidery following its curved surface.
export function novaToys(T, sku, color, kit) {
  const seated = sku === "plushie_nova_pajamas";
  const devil = sku === "plushie_devil";
  if (!seated && !devil && sku !== "plushie_purple") throw Error("Unknown Nova plush " + sku);
  const root = new T.Group();
  const { sin, cos, PI, abs, max, pow, exp } = Math;
  const spow = (x, p) => Math.sign(x) * pow(abs(x), p);
  const felt = value => new T.MeshLambertMaterial({color: value, side: T.DoubleSide});
  const hair = felt(0x241f21);
  const hairLight = felt(0x292427);
  const thread = felt(0x161116);
  const cream = felt(0xffd8af);
  const blush = felt(devil ? 0xff9e6b : 0xffac96);
  const eye = devil ? thread : new T.MeshStandardMaterial({ color: 0x140d0a, roughness: .29 });
  const white = felt(0xfff9ef);
  const bow = felt(devil ? 0xf20c2e : seated ? 0x19141b : 0xd49ddf);
  function add(geometry, mat, parent = root) {
    const obj = new T.Mesh(geometry, mat);
    parent.add(obj);
    return obj;
  }
  function ball(mat, pos, scale, power = 1, parent, segments = 16) {
    const geometry = new T.SphereGeometry(1, segments, Math.ceil(segments * .69));
    if (power !== 1) {
      const a = geometry.attributes.position;
      for (let i=0; i<a.count; i++) {
        a.setXYZ(i, spow(a.getX(i),power), spow(a.getY(i),power), spow(a.getZ(i),power));
      }
      geometry.computeVertexNormals();
    }
    const obj = add(geometry, mat, parent);
    obj.scale.set(...scale);
    obj.position.set(...pos);
    return obj;
  }
  function band(mat, cols, rows, sample) {
    const xyz = [], indices = [];
    for (let j = 0; j <= rows; ++j) for (let i = 0; i <= cols; ++i) {
      xyz.push(...sample(i/cols, j/rows));
      if (i === cols || j === rows) continue;
      const a = j*(cols + 1) + i, b = a + cols + 1;
      indices.push(a, a+1, b, b, a+1, b+1);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return add(geometry, mat);
  }
  // Taper a strand from its stitched root to a soft pointed end. The changing
  // cross section is perpendicular to the spine, even as the tip curves.
  function strand(mat, width, points, taper = 1, flat = 1) {
    const spine = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    const segments = points.length * 3;
    const tube = new T.TubeGeometry(spine, segments, width, 10);
    const a = tube.attributes.position;
    const center = new T.Vector3();
    for (let j = 0; j <= segments; ++j) {
      const t = j/segments;
      const k = (.41 + .59 * sin(PI * Math.min(.5, t * 3.1))) * pow(1 - t*t, taper);
      spine.getPointAt(t,center);
      for (let i=0;i<=10;i++) {
        const n = j*11 + i;
        a.setXYZ(n, center.x + (a.getX(n)-center.x)*k,
          center.y + (a.getY(n)-center.y)*k, center.z + (a.getZ(n)-center.z)*k*flat);
      }
    }
    tube.computeVertexNormals();
    return add(tube, mat);
  }
  function seam(mat, width, points) {
    const spine = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
    return add(new T.TubeGeometry(spine, points.length * 3, width, 6), mat);
  }
  const faceZ = (x,y) => .306 + .71*pow(max(0,1-pow(abs(x/1.069),2.5)-pow(abs((y+.144)/.905),2.5)),.4);
  ball(cream,[0,-.144,.306],[1.069,.905,.71],.8,root,44);
  ball(hair,[0,-.02,-.245],[1.271,1.241,.921],.9,root,34);
  for (const s of [-1,1]) {
    const x = .515 * s, y = -.216;
    const ex = seated ? .119 : .144, ey = seated ? .146 : .168;
    ball(eye,[x,y,faceZ(x,y)+.007],[ex,ey,.064],.96).rotation.y = s*.312;
    if (!devil) ball(white,[x-.031,y+.063,faceZ(x-.031,y+.063)+.062],[.027,.029,.017]);
    if (seated) {
      for (let i=0;i<2;i++) strand(thread,.016,[
        [x,y+.024,faceZ(x,y)+.014],
        [x+s*.107,y+.055-i*.042,faceZ(x+s*.107,y+.055)+.014],
        [x+s*(.174+i*.013),y+.124-i*.061,faceZ(x+s*.171,y+.095)+.01]
      ],.7);
    }
    // A radially tessellated patch prevents the edges lifting at the cheeks.
    band(blush,22,6,(u,v) => {
      const x = .718*s + (seated ? .125 : .144)*cos(u*PI*2)*v;
      const y = -.497 + .137*sin(u*PI*2)*v;
      return [x,y,faceZ(x,y)+.008];
    });
  }
  const smile = Array.from({length:9},(_,i)=>{
    const x = (i-4)/4;
    const y = -.533 + (devil ? .059 : .115)*x*x;
    const px = x*(devil ? .245 : .205);
    return [px, y, faceZ(px,y)+.009];
  });
  seam(thread,.026,smile);
  for (const i of [0,8]) ball(thread,smile[i],[.026,.026,.026]);
  if (devil) for (const s of [-1,1]) {
    const fang = add(new T.ConeGeometry(.051,.135,12),white);
    fang.rotation.x = PI-.2;
    fang.position.set(.149*s,-.57,faceZ(.149,-.57)+.019);
  }

  // Crown and backing meet the lower fringe in a rolled velvet edge.
  function crown(a,t) {
    const x = sin(a), f = cos(a);
    const front = Math.min(1, max(0, (f+.075)/.667));
    const edge = -.865 + front*(1.046+.054*x+.306*exp(-((x-.367)**2)/.054));
    const phi = Math.asin(edge/1.245);
    const b = phi + (PI/2-phi)*t;
    return [1.30*x*cos(b), 1.245*sin(b), 1.141*f*cos(b)-.034];
  }
  band(hair,64,20,(u,v)=>crown(PI*2*u,v));
  band(hair,64,3,(u,v)=>{
    const [x,y,z] = crown(PI*2*u,0);
    return [x*(1-v*.21),y-.032*sin(v*PI),z*(1-v*.25)];
  });
  seam(hairLight,.008,Array.from({length:17},(_,i)=>crown(PI,i/16)));
  strand(hairLight,.194,[[.32,.864,.718],[.04,.641,.933],[-.384,.357,.967],[-.748,.211,.776],[-.99,.063,.514]],.9,.56);
  strand(hair,.153,[[.466,.881,.537],[.41,.599,.872],[.29,.381,1.01],[.098,.119,1.051]],.79,.45);
  const end = seated ? -1.44 : -1.246;
  for (const s of [-1,1]) {
    strand(hairLight,.168,[
      [.79*s,.73,.474],[1.026*s,.292,.58],[1.047*s,-.27,.587],
      [.958*s,-.747,.507],[.716*s,-.961,.51]],.6,.87);
    strand(hair,.153,[
      [1.06*s,.441,.119],[1.181*s,.049,.188],[1.26*s,-.42,.207],
      [1.379*s,-.584,.237],[1.517*s,-.613,.213]],.63);
    strand(hairLight,.218,[
      [.961*s,-.454,-.063],[1.12*s,-.78,.018],[1.136*s,end+.211,.071],
      [1.015*s,end,.152]],.62);
    strand(hair,.225,[
      [.95*s,-.57,.047],[.915*s,-.897,.124],[.793*s,end+.136,.225],[.673*s,end,.331]],.76);
    for (let i=0;i<3;i++) {
      const a = .26 + .427*i;
      const x = sin(a)*s, z = -cos(a);
      strand(i%2 ? hairLight : hair,.233,[
        [x*1.04,-.18,z*.831-.193],[x*1.173,-.672,z*.82-.188],
        [x*1.025,-.999,z*.652-.12],[x*.824,-1.206-i*.016,z*.53-.063]],.64);
    }
    if (devil) strand(bow,.243,[
      [.734*s,.79,.142],[.94*s,1.062,.141],[1.023*s,1.329,.097],[.964*s,1.603,.076]],.78);
  }
  // A gathered two-loop bow with one pinched center knot.
  const ribbon = new T.Group();
  root.add(ribbon);
  const side = devil || seated ? 1 : -1;
  ribbon.position.set(.875*side,.591,.725);
  ribbon.rotation.set(-.24,.424*side,-.25*side);
  for (const s of [-1,1]) {
    const loop = ball(bow,[s*.239,0,0],[.239,.299,.132],.82,ribbon,24);
    const a = loop.geometry.attributes.position;
    for (let i=0;i<a.count;i++) {
      const x = a.getX(i), y = a.getY(i);
      a.setY(i,y*(.753+.304*x*s));
      a.setZ(i,a.getZ(i)*(1-.296*exp(-y*y/.061)*(1-x*s)));
    }
    loop.geometry.computeVertexNormals();
  }
  ball(bow,[0,0,.067],[.119,.127,.118],.69,ribbon);
  if (!seated) return root;

  // Pajama onesie with a repeating embroidery texture. The back label is
  // drawn into its UVs so it remains flush at every angle.
  function stars(torso) {
    const canvas = document.createElement("canvas");
    canvas.width=1024; canvas.height=512;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#242124";
    ctx.fillRect(0,0,1024,512);
    ctx.fillStyle="#44696a";
    const count=torso ? 14 : 8;
    for (let i=0;i<count;i++) for(let j=0;j<5;j++) {
      const x = 1024*(i+.5)/count, y = 46+j*107+25*(i%2);
      if (torso && Math.abs(x-256)<152 && y>94 && y<280) continue;
      ctx.beginPath();
      for (let k=0;k<10;k++) {
        const a = k*PI/5+.16*sin(j*13+i);
        const r = (k%2 ? .156 : .28)*1024/count;
        ctx.lineTo(x+r*sin(a),y-r*cos(a)*1.45);
      }
      ctx.closePath();ctx.fill();
    }
    if (torso) {
      ctx.fillStyle="#e6bb7b";
      ctx.font="bold 81px sans-serif";
      ctx.textAlign="center";
      ctx.fillText("NOVA",256,228);
    }
    const texture = new T.CanvasTexture(canvas);
    texture.colorSpace = T.SRGBColorSpace;
    texture.anisotropy = 4;
    return new T.MeshLambertMaterial({map:texture});
  }
  const limbs=stars(false);
  const body=ball(stars(true),[0,-1.765,0],[1.021,.857,.744],.854,root,36);
  body.rotation.y = PI;
  ball(thread,[0,-1.007,.024],[.525,.116,.54]);
  seam(thread,.035,[[0,-1.03,.506],[0,-1.309,.666],[0,-1.78,.754],[0,-2.294,.645]]);
  ball(felt(0x5c5550),[0,-1.187,.623],[.04,.083,.045],.75);
  for (const s of [-1,1]) {
    const sleeve=ball(limbs,[.843*s,-1.463,.054],[.311,.588,.351],.86);
    sleeve.rotation.z = s*.555;
    ball(thread,[1.088*s,-1.834,.104],[.279,.115,.315]).rotation.z=s*.49;
    ball(cream,[1.14*s,-1.956,.154],[.245,.246,.276],.9);
    const boot=ball(limbs,[.717*s,-2.283,.464],[.449,.435,.677],.879,root,24);
    boot.rotation.y = s*.296;
    boot.rotation.x=.164;
    const sole = ball(thread,[.917*s,-2.337,1.038],[.365,.362,.135],.852);
    sole.rotation.set(.164,s*.306,0);
  }
  return root;
}
