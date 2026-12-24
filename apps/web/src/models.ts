import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import type { Color, PieceSymbol } from 'chess.js';
const ivory = 0xffedca,
  coal = 0x393341,
  orange = 0xffb021,
  ink = 0x372e39;
const { sin, cos, PI, max, min, abs } = Math,
  tau = 2 * PI,
  clamp = (t: number) => min(1, max(t, 0));
const group = (p?: T.Object3D, x = 0, y = 0, z = 0) => {
  const o = new T.Group();
  o.position.set(x, y, z);
  p?.add(o);
  return o;
};

// Build one resource pool per canvas. Clones share baked geometry and material.
// The small warps and warm diffuse rim keep surfaces soft without environment maps.
export function createModels(scene: T.Scene, robotScene: T.Scene) {
  const files = 'abcdefgh';
  const cache = new Map<string, T.Group>();
  const geometries = new Set<T.BufferGeometry>();
  const textures = new Set<T.Texture>();
  const shades = new Set<T.MeshBasicMaterial>();

  const hands: T.Group[] = [];
  const eyes: T.Group[] = [];
  const clay = new T.ShaderMaterial({
    vertexColors: true,
    vertexShader: `
 varying vec3 base; varying vec3 p;varying vec3 n;varying vec3 v;
 void main(){
   p=position; base=color;
   n=normalize(normalMatrix*normal);
   vec4 vert=modelViewMatrix*vec4(position,1.);
   v=-vert.xyz;
   gl_Position=projectionMatrix*vert;
 }`,
    fragmentShader: `
 varying vec3 base;varying vec3 p;varying vec3 n;varying vec3 v;
 float hash(vec2 pos){vec3 p3=fract(vec3(pos.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 void main(){
   vec3 N=normalize(n);vec3 V=normalize(v);
   float grit=hash(floor(gl_FragCoord.xy))-.5;
   vec3 w=p*10.8;
   float ridges=sin(length(w.xy+vec2(-2.1,1.7))*19.+sin(w.y)*2.+cos(w.z)*.9);
   vec3 dents=vec3(sin(w.x+cos(w.y)),cos(w.y*.93+sin(w.z)),sin(w.z*.71+sin(w.x)));
   N=normalize(N+.04*dents+.017*ridges+.034*grit);
   vec3 K=normalize(vec3(-.58,.79,.43));
   float lam=dot(N,K);
   float sky=.5+.5*N.y;
   float rim=pow(clamp(1.-dot(N,V),0.,1.),2.25)*(.16+.84*sky);
   float fill=.269+.231*sky+.72*pow(max(0.,(lam+.23)/1.23),1.36);
   vec3 rgb=base*vec3(1.03,.995,.978)*fill+base*vec3(.17,.068,.03)*(1.-sky);
   rgb+=vec3(1.,.82,.59)*rim*(.33+.34*base);
   rgb+=vec3(.075,.061,.046)*pow(max(0.,dot(N,normalize(vec3(-.44,.73,.72)))),5.);
   rgb+=vec3(.009,.008,.014)*sky;
   gl_FragColor=vec4(rgb,1.);
   #include <colorspace_fragment>
   gl_FragColor.rgb+=grit*.038+ridges*.004;
 }`,
  });
  function add(p: T.Group, g: T.BufferGeometry, c: number, x = 0, y = 0, z = 0) {
    const m = new T.Mesh(g, clay);
    m.userData.hue = c;
    m.position.set(x, y, z);
    p.add(m);
    return m;
  }
  function block(
    p: T.Group,
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.09,
    seg = 2,
  ) {
    return add(p, new RoundedBoxGeometry(w, h, d, seg, r), c, x, y, z);
  }
  function oval(p: T.Group, c: number, x: number, y: number, z: number, w: number, h = w, d = w, N = 18) {
    return add(p, new T.SphereGeometry(1, N, Math.ceil(N * 0.64)).scale(w, h, d), c, x, y, z);
  }
  function profile(p: T.Group, c: number, pts: number[][]) {
    const curve = new T.SplineCurve(pts.map((a) => new T.Vector2(...a)));
    return add(p, new T.LatheGeometry(curve.getPoints(pts.length * 2), 24), c);
  }
  function ring(p: T.Group, c: number, r: number, w: number, h: number) {
    const a = add(p, new T.TorusGeometry(r, w, 8, 28), c, 0, h, 0);
    a.rotation.x = PI / 2;
    return a;
  }
  function strand(p: T.Group, c: number, pts: number[][], r: number, closed = false) {
    return add(
      p,
      new T.TubeGeometry(
        new T.CatmullRomCurve3(
          pts.map((a) => new T.Vector3(a[0], a[1], a[2])),
          closed,
        ),
        closed ? 64 : 21,
        r,
        9,
        closed,
      ),
      c,
    );
  }
  function pack(p: T.Group, warp = 0, ao = false) {
    const parts: T.BufferGeometry[] = [];
    p.children.slice().forEach((m) => {
      if (!(m instanceof T.Mesh) || m.material !== clay) return;
      m.updateMatrix();
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
      g.applyMatrix4(m.matrix);
      g.deleteAttribute('uv');
      const a = g.attributes.position,
        colors = new Float32Array(a.count * 3),
        rgb = new T.Color(m.userData.hue);
      for (let i = 0; i < a.count; i++) {
        const x = a.getX(i),
          y = a.getY(i),
          z = a.getZ(i);
        let sh = ao ? 0.77 + 0.23 * clamp(y * 3.5) - 0.19 * Math.exp(-((y - 0.26) ** 2) / 0.0018) : 1;
        sh *= 1 + 0.019 * sin(x * 18 + z * 13) * cos(y * 14 - z * 9);
        if (warp)
          a.setXYZ(
            i,
            x + warp * sin(11 * y + 3 * z) * cos(x * 9),
            y + warp * cos(9 * z + 3 * y) * sin(x * 7),
            z + warp * cos(8 * x - 3 * z) * sin(y * 9),
          );
        colors[3 * i] = rgb.r * sh;
        colors[3 * i + 1] = rgb.g * sh;
        colors[3 * i + 2] = rgb.b * sh;
      }
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
      parts.push(g);
      p.remove(m);
      m.geometry.dispose();
    });
    if (parts.length) {
      const baked = mergeGeometries(parts);
      geometries.add(baked);
      p.add(new T.Mesh(baked, clay));
    }
    return p;
  }
  function fig(type: PieceSymbol, side: Color) {
    const key = type + side;
    if (cache.has(key)) return cache.get(key)!.clone();
    const p = group(),
      c = side === 'w' ? ivory : coal,
      trim = side === 'w' ? 0xf2ab4c : 0xf6a533;
    const r = type === 'p' ? 0.332 : type === 'q' || type === 'k' ? 0.395 : 0.365;
    profile(p, c, [
      [0, 0.015],
      [r - 0.12, 0.013],
      [r - 0.044, 0.027],
      [r, 0.078],
      [r, 0.15],
      [r - 0.035, 0.201],
      [r - 0.09, 0.221],
      [0, 0.207],
    ]);
    if (type === 'k' || type === 'q') ring(p, trim, r - 0.041, 0.028, 0.191);
    if (type === 'n') {
      const mane = side === 'w' ? 0xe4b984 : 0x352e42;
      oval(p, c, -0.044, 0.436, 0, 0.253, 0.358, 0.196).rotation.z = 0.27;
      for (let i = 0; i < 5; i++)
        oval(p, mane, -0.256 + 0.014 * (i - 1) ** 2, 0.355 + i * 0.122, 0, 0.115, 0.128, 0.171);
      oval(p, c, -0.034, 0.768, 0, 0.262, 0.248, 0.208);
      oval(p, c, 0.182, 0.687, 0, 0.255, 0.167, 0.178).rotation.z = -0.415;
      oval(p, c, 0.309, 0.623, 0, 0.133, 0.124, 0.156);
      for (const s of [-1, 1]) {
        oval(p, c, -0.099, 0.96, 0.106 * s, 0.071, 0.153, 0.077).rotation.z = 0.39;
        oval(p, side === 'w' ? ink : 0xffc655, 0.087, 0.817, s * 0.183, 0.039, 0.048, 0.022, 16);
        oval(p, mane, 0.363, 0.652, s * 0.128, 0.022, 0.018, 0.012, 12);
      }
    } else {
      const h = { p: 0.386, k: 0.755, r: 0.505, b: 0.587, q: 0.695 }[type],
        neck = type === 'r' ? 0.223 : type === 'p' ? 0.149 : 0.166;
      profile(p, c, [
        [0, 0.172],
        [r - 0.088, 0.176],
        [r - 0.066, 0.221],
        [r - 0.101, 0.288],
        [neck + 0.005, h * 0.78],
        [neck, h - 0.035],
        [neck + 0.065, h],
        [0, h + 0.043],
      ]);
      oval(p, c, 0, h, 0, neck + 0.092, 0.078, neck + 0.092);
      if (type === 'p') oval(p, c, 0, h + 0.202, 0, 0.251, 0.254, 0.25);
      if (type === 'b') {
        profile(p, c, [
          [0, h + 0.023],
          [0.147, h + 0.046],
          [0.24, h + 0.148],
          [0.232, h + 0.277],
          [0.114, h + 0.43],
          [0.064, h + 0.48],
          [0, h + 0.484],
        ]);
        oval(p, c, 0, h + 0.497, 0, 0.08);
        strand(
          p,
          side === 'w' ? 0xb28458 : 0x211e2b,
          [
            [0.005, h + 0.155, 0.237],
            [0.057, h + 0.272, 0.223],
            [0.108, h + 0.356, 0.149],
          ],
          0.021,
        );
      }
      if (type === 'r') {
        profile(p, c, [
          [0, 0.509],
          [0.22, 0.49],
          [0.307, 0.557],
          [0.318, 0.684],
          [0.29, 0.737],
          [0, 0.725],
        ]);
        for (let i = 0; i < 6; i++) {
          const a = (i * PI) / 3;
          block(p, c, 0.217 * sin(a), 0.768, 0.217 * cos(a), 0.175, 0.215, 0.195, 0.056, 2).rotation.y = a;
        }
      }
      if (type === 'q') {
        profile(p, c, [
          [0, h],
          [0.147, h + 0.014],
          [0.205, h + 0.158],
          [0.29, h + 0.306],
          [0.28, h + 0.352],
          [0, h + 0.346],
        ]);
        for (let i = 0; i < 7; i++)
          oval(
            p,
            c,
            0.218 * sin((i * tau) / 7),
            h + 0.353,
            0.218 * cos((i * tau) / 7),
            0.084,
            0.129,
            0.084,
            16,
          );
        oval(p, trim, 0, h + 0.418, 0, 0.123);
      }
      if (type === 'k') {
        oval(p, c, 0, h + 0.175, 0, 0.304, 0.217, 0.304);
        block(p, c, 0, h + 0.517, 0.015, 0.139, 0.454, 0.161, 0.064).rotation.x = 0.24;
        block(p, c, 0, h + 0.555, 0.023, 0.425, 0.134, 0.158, 0.063).rotation.x = 0.24;
      }
    }
    pack(p, 0.006, true);
    cache.set(key, p);
    return p.clone();
  }
  function texture(
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ) {
    const a = document.createElement('canvas');
    a.width = w;
    a.height = h;
    draw(a.getContext('2d')!, w, h);
    const t = new T.CanvasTexture(a);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    textures.add(t);
    return t;
  }
  const soft = texture(128, 128, (ctx, w, h) => {
    const c = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [r, a] of [
      [0, 1],
      [0.38, 0.86],
      [0.58, 0.48],
      [0.8, 0.12],
      [1, 0],
    ])
      c.addColorStop(r, 'rgba(52,20,12,' + a + ')');
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, w, h);
  });
  const plane = new T.PlaneGeometry(1, 1);
  function shadow(
    p: T.Object3D,
    x: number,
    z: number,
    w: number,
    d: number,
    y = 0.009,
    alpha = 0.5,
    tex = soft,
  ) {
    const m = new T.Mesh(
      plane,
      new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: alpha, depthWrite: false }),
    );
    shades.add(m.material);
    m.rotation.x = -PI / 2;
    m.scale.set(w, d, 1);
    m.position.set(x, y, z);
    p.add(m);
    return m;
  }
  function makeBoard() {
    const table = group(scene);
    block(table, 0x78391f, 0, -0.395, 0, 9.02, 0.24, 9.02, 0.117);
    block(table, 0xe89d48, 0, -0.315, 0, 9.1, 0.122, 9.1, 0.061);
    block(table, 0x995032, 0, -0.171, 0, 9.17, 0.332, 9.17, 0.145);
    block(table, 0x56271c, 0, -0.08, 0, 8.13, 0.156, 8.13, 0.077);
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        block(
          table,
          (i + j) % 2 ? 0xf6d9a9 : 0xa46542,
          i - 3.5,
          -0.05,
          j - 3.5,
          0.998,
          0.102,
          0.998,
          0.038,
          1,
        );
      }
    for (const s of [-1, 1])
      for (const l of [-1, 1]) oval(table, 0xffb649, 4.245 * s, 0, 4.245 * l, 0.077, 0.044, 0.076, 14);
    pack(table, 0.0018);
    const t = texture(1024, 1024, (c) => {
      c.scale(0.5, 0.5);
      c.fillStyle = '#fff0c8';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = '600 62px "IBM Plex Mono"';
      for (let i = 0; i < 8; i++)
        for (const side of [-1, 1]) {
          const a = 1024 + (i - 3.5) * 224,
            b = 1024 + side * 949;
          c.fillText(files[i], a, b - 3);
          c.fillText(String(8 - i), b, a);
        }
      c.strokeStyle = '#efa354';
      c.lineWidth = 4;
      c.beginPath();
      c.roundRect(33, 33, 1982, 1982, 32);
      c.stroke();
    });
    shadow(scene, 0, 0, 9.143, 9.143, 0.006, 1, t);
    const footprint = texture(512, 512, (c) => {
      c.shadowBlur = 23;
      c.shadowColor = '#451b09';
      c.fillStyle = '#421a0c';
      c.beginPath();
      c.roundRect(33, 33, 446, 446, 12);
      c.fill();
    });
    shadow(scene, 0.082, 0.06, 10.37, 10.37, -0.52, 0.68, footprint);
    shadow(scene, 0.21, 0.16, 10.93, 10.93, -0.55, 0.175, footprint);
  }

  const bot = group(robotScene),
    head = group(bot, 0, 1.295, 0);
  block(bot, 0xffad16, 0, 0.362, -0.014, 1.43, 1.02, 0.94, 0.438, 6);
  block(bot, ivory, 0, 0.383, 0.212, 1.19, 0.81, 0.658, 0.31, 5);
  block(bot, orange, 0, 0.362, 0.52, 0.555, 0.428, 0.146, 0.073);
  const h = group(head);
  block(h, ivory, 0, 0, 0, 2.09, 1.63, 1.47, 0.614, 8);
  block(h, 0xc9874b, 0, -0.052, 0.393, 1.831, 1.351, 0.832, 0.413, 7);
  block(h, ink, 0, -0.05, 0.44, 1.794, 1.303, 0.814, 0.399, 8);
  for (const s of [-1, 1]) {
    oval(h, ink, 1.003 * s, -0.018, 0, 0.221, 0.449, 0.435);
    oval(h, orange, 1.074 * s, -0.024, 0, 0.224, 0.397, 0.392);
    const eye = group(head, 0.382 * s, -0.02, 0.846);
    oval(eye, 0xffc132, 0, 0, 0, 0.119, 0.235, 0.065);
    pack(eye, 0.003);
    eyes.push(eye);
    const hand = group(bot, 0.725 * s, 0.064, 0.56);
    oval(hand, ivory, 0, 0, 0, 0.332, 0.222, 0.318);
    oval(hand, ivory, -s * 0.184, 0.03, 0.136, 0.155, 0.166, 0.179);
    pack(hand, 0.005);
    hands.push(hand);
    shadow(bot, 0.73 * s, 0.64, 1.15, 0.54, -0.137, 0.65).rotation.x = -1.12;
  }
  pack(h, 0.007);
  const antenna = group(head, 0, 0.724, 0);
  block(antenna, ink, 0, 0.237, 0, 0.112, 0.57, 0.112, 0.055);
  oval(antenna, orange, 0, 0.577, 0, 0.198);
  pack(antenna, 0.003);
  antenna.rotation.z = -0.15;
  shadow(bot, 0.055, 0.46, 2.86, 0.61, -0.147, 0.49).rotation.x = -1.015;
  pack(bot, 0.006);

  const layers = group(scene),
    markers = group(scene),
    debris = group(scene);
  function stamp(kind: 'last' | 'take' | 'select' | 'dot') {
    if (cache.has(kind)) return cache.get(kind)!.clone();
    const p = group();
    if (kind === 'last' || kind === 'select') {
      const pts: number[][] = [];
      for (let i = 0; i < 4; i++)
        for (let j = 0; j <= 4; j++) {
          const a = ((i + j / 4) * PI) / 2,
            b = ((i + 0.5) * PI) / 2;
          pts.push([
            Math.sign(cos(b)) * 0.365 + 0.092 * cos(a),
            0.031,
            Math.sign(sin(b)) * 0.365 + 0.092 * sin(a),
          ]);
        }
      strand(p, kind === 'last' ? 0xff5b0e : 0xffce2c, pts, 0.045, true);
    } else if (kind === 'take') {
      ring(p, 0xffc11d, 0.43, 0.049, 0.049);
    } else {
      oval(p, 0x923e16, 0, 0.023, 0, 0.142, 0.041, 0.142, 16);
      oval(p, 0xffb016, 0, 0.065, 0, 0.127, 0.062, 0.127, 18);
    }
    pack(p, 0.002);
    cache.set(kind, p);
    return p.clone();
  }
  function crumbs(p: T.Vector3, c: number) {
    const small = window.innerWidth < 800;
    const blobs = Array.from({ length: small ? 10 : 16 }, (_, i) => {
      const color = i % 6 === 0 ? orange : c;
      const key = 'crumb' + color;
      if (!cache.has(key)) {
        const g = group();
        oval(g, color, 0, 0, 0, 1, 0.82, 0.94, 9);
        pack(g, 0.09);
        cache.set(key, g);
      }
      const g = cache.get(key)!.clone();
      debris.add(g);
      const m = shadow(debris, 0, 0, 0.19, 0.13, 0.018, 0.37);
      const a = i * 2.4,
        r = 0.55 + (0.63 * ((i * 31) % 17)) / 17;
      return {
        g,
        m,
        x: r * cos(a),
        z: r * sin(a),
        h: 0.235 + (0.52 * (i % 6)) / 6,
        r: 0.043 + (0.058 * (i % 5)) / 5,
        last: 0.47 + 0.028 * (i % 8),
      };
    });
    return (t: number) => {
      for (const { g, m, x, z, h, r, last } of blobs) {
        const u = clamp(t / last),
          d = 0.19 + 0.81 * (1 - (1 - u) ** 2.45),
          j = u < 0.7 ? u / 0.7 : (u - 0.7) / 0.3,
          y = (u < 0.7 ? 1 : 0.14) * 4 * h * j * (1 - j);
        const s = r * (1 - clamp((u - 0.6) / 0.4) ** 2);
        g.position.set(p.x + x * d, s + y, p.z + z * d);
        g.rotation.set(j * 5, j * 6, j * 2);
        g.scale.setScalar(s);
        m.position.x = g.position.x;
        m.position.z = g.position.z;
        m.scale.set(3.5 * s, 3 * s, 1);
        m.material.opacity = 0.4 / (1 + 5 * y);
        if (u >= 1 && g.parent) {
          shades.delete(m.material);
          m.material.dispose();
          debris.remove(g, m);
        }
      }
    };
  }
  function pose(t: number, shock = 0, lean = 0) {
    const blink = t % 4250,
      ey = blink < 160 ? 0.09 + (0.91 * abs(blink - 80)) / 80 : 1;
    for (const eye of eyes) eye.scale.y = ey;
    head.rotation.z = -0.051 + lean * 0.093 - shock * 0.085;
    head.rotation.x = 0.019 + shock * 0.166;
    head.rotation.y = 0.022 + lean * 0.118;
    head.position.y = 1.295 - shock * 0.092;
    antenna.rotation.z = -0.14 + 0.35 * shock;
    hands[0].position.y = 0.064 + 0.16 * max(0, shock);
  }

  function dispose() {
    geometries.forEach((g) => g.dispose());
    textures.forEach((t) => t.dispose());
    shades.forEach((m) => m.dispose());
    plane.dispose();
    clay.dispose();
  }
  makeBoard();
  return {
    fig,
    shadow,
    removeShadow: (m: ReturnType<typeof shadow>) => {
      shades.delete(m.material);
      m.material.dispose();
      m.removeFromParent();
    },
    stamp,
    crumbs,
    pose,
    layers,
    markers,
    debris,
    dispose,
  };
}
