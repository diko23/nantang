import { Chess, type Move } from 'chess.js';
import * as T from 'three';
import { createModels } from './models';
import { continuation, jump, secondarySquares, type Position } from './motion';

interface View extends Position {
  selected: string;
  legal: readonly string[];
}

function point(square: string) {
  return new T.Vector3(square.charCodeAt(0) - 100.5, 0, 4.5 - Number(square[1]));
}

// No seat, API or local opponent. Only an accepted server history can start a jump.
export function createClay(
  canvas: HTMLCanvasElement,
  board: HTMLDivElement,
  onMotion: (active: boolean) => void,
  onFailure: () => void,
) {
  const scene = new T.Scene();
  const robot = new T.Scene();
  const camera = new T.PerspectiveCamera(40, 1, 0.1, 64);
  const portrait = new T.OrthographicCamera(-2, 2, 2, -2, 0.01, 100);
  portrait.position.set(0, 2.05, 9);
  portrait.lookAt(0, 1.37, 0);
  const buttons = [...board.querySelectorAll<HTMLButtonElement>('button[data-square]')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  gl.autoClear = false;
  const art = createModels(scene, robot);
  type Shadow = ReturnType<typeof art.shadow>;
  interface Man {
    shape: T.Group;
    core: Shadow;
    cast: Shadow;
    radius: number;
  }
  const men = new Map<string, Man>();
  let view: View | undefined;
  let frame = 0,
    disposed = false;
  let dust: ((seconds: number) => void) | undefined;
  const ray = new T.Raycaster();

  function draw() {
    gl.clear();
    gl.render(robot, portrait);
    gl.clearDepth();
    gl.render(scene, camera);
  }

  function resize() {
    if (disposed) return;
    const { width: w, height: h } = canvas.getBoundingClientRect();
    if (!w || !h) return;
    const ratio = w / h,
      upright = ratio < 1.25,
      phone = ratio < 0.78;
    // One bounded backbuffer; no render loop when the board is idle.
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65, Math.sqrt(1550000 / (w * h))));
    gl.setSize(w, h, false);
    const angle = ((phone ? 55 : upright ? 51 : 45) * Math.PI) / 180,
      distance = phone ? 23 : 20;
    camera.position.set(0, distance * Math.sin(angle), distance * Math.cos(angle));
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const k = Math.min((phone ? 0.061 : upright ? 0.065 : 0.089) * h, (upright ? 0.092 : 0.061) * w);
    camera.aspect = ratio;
    camera.fov = (360 / Math.PI) * Math.atan(h / (2 * k * distance));
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = 2 * (phone ? 0.585 : upright ? 0.57 : 0.594) - 1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const scale = 3.15 / (phone ? 0.245 : 0.266);
    portrait.left = -scale * ratio * 0.5;
    portrait.right = -portrait.left;
    portrait.top = scale * (phone ? 0.162 : 0.144);
    portrait.bottom = portrait.top - scale;
    portrait.updateProjectionMatrix();

    // Project the button corners with the same camera. The DOM remains the only
    // keyboard grid, including in fallback mode and after a context loss.
    function project(x: number, z: number) {
      const p = new T.Vector3(x, 0.012, z).project(camera);
      return { x: (0.5 + p.x * 0.5) * w, y: (0.5 - p.y * 0.5) * h };
    }
    for (const el of buttons) {
      const center = point(el.dataset.square!);
      const x = center.x - 0.5,
        z = center.z - 0.5;
      const corners = [project(x, z), project(x + 1, z), project(x + 1, z + 1), project(x, z + 1)];
      const left = Math.min(...corners.map((p) => p.x)),
        right = Math.max(...corners.map((p) => p.x));
      const top = corners[0].y;
      const polygon = corners.map((p) => p.x - left + 'px ' + (p.y - top) + 'px').join(',');
      Object.assign(el.style, {
        left: left + 'px',
        top: top + 'px',
        width: right - left + 'px',
        height: corners[2].y - top + 'px',
        clipPath: 'polygon(' + polygon + ')',
      });
    }
    draw();
  }
  function place(man: Man, p: T.Vector3, lift = 0) {
    const { shape, core, cast, radius: r } = man;
    shape.position.copy(p);
    shape.position.y = lift + 0.012;
    core.position.set(p.x, 0.017, p.z);
    core.material.opacity = 0.77 / (1 + lift * 5);
    core.scale.setScalar(r * (1 + lift * 0.22));
    cast.position.set(p.x + 0.147 + lift * 0.22, 0.013, p.z + 0.123 + lift * 0.126);
    cast.material.opacity = 0.42 / (1 + lift * 1.65);
    cast.scale.set(r * 1.49 + lift * 0.37, r * 1.163 + lift * 0.38, 1);
    cast.rotation.z = -0.7;
  }
  function sync(fen: string) {
    for (const m of men.values()) {
      art.removeShadow(m.core);
      art.removeShadow(m.cast);
      m.shape.removeFromParent();
    }
    men.clear();
    for (const piece of new Chess(fen).board().flat()) {
      if (!piece) continue;
      const shape = art.fig(piece.type, piece.color);
      const p = point(piece.square);
      if (piece.type === 'n') shape.rotation.y = p.x > 0 ? Math.PI + 0.19 : -0.19;
      art.layers.add(shape);
      const man = {
        shape,
        core: art.shadow(art.layers, 0, 0, 1, 1),
        cast: art.shadow(art.layers, 0, 0, 1, 1),
        radius: piece.type === 'p' ? 0.92 : 1.04,
      };
      men.set(piece.square, man);
      place(man, p);
    }
  }
  function mark() {
    art.markers.clear();
    if (!view) return;
    function put(square: string, kind: Parameters<typeof art.stamp>[0]) {
      const marker = art.stamp(kind);
      marker.position.copy(point(square));
      art.markers.add(marker);
    }
    const recent = view.history.at(-1);
    if (recent) {
      put(recent.slice(0, 2), 'last');
      put(recent.slice(2, 4), 'last');
    }
    const { selected, legal } = view;
    if (!selected) return;
    put(selected, 'select');
    const pawn = new Chess(view.fen).get(selected as import('chess.js').Square)?.type === 'p';
    for (const to of new Set(legal.filter((m) => m.startsWith(selected)).map((m) => m.slice(2, 4)))) {
      put(to, men.has(to) || (pawn && selected[0] !== to[0]) ? 'take' : 'dot');
    }
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    dust?.(1);
    dust = undefined;
    art.pose(400);
  }
  function settle() {
    stop();
    if (view) sync(view.fen);
    mark();
    draw();
    onMotion(false);
  }
  function animate(moves: Move[]) {
    const [move, ...next] = moves;
    const man = men.get(move.from);
    if (!man) {
      settle();
      return;
    }
    const from = point(move.from),
      to = point(move.to);
    const { rook, victim } = secondarySquares(move);
    const captured = men.get(victim);
    const start = performance.now();
    const duration = move.piece === 'n' ? 0.33 : 0.247;
    const height = move.piece === 'n' ? 1.36 : 0.55 + to.distanceTo(from) * 0.086;
    function step(now: number) {
      if (disposed || !man) return;
      if (reduced.matches || document.hidden) {
        settle();
        return;
      }
      const { progress, lift, squash, landed, lean } = jump(
        Math.max(0, (now - start) / 1000),
        duration,
        height,
      );
      const p = from.clone().lerp(to, progress);
      place(man, p, lift);
      const width = 1 / Math.sqrt(squash);
      man.shape.scale.set(width, squash, width);
      man.shape.rotation.z = (from.x - to.x) * 0.05 * lean;
      man.shape.rotation.x = (to.z - from.z) * 0.04 * lean;
      if (rook) {
        const castle = men.get(rook[0]);
        if (castle)
          place(castle, point(rook[0]).lerp(point(rook[1]), progress), 0.115 * Math.sin(Math.PI * progress));
      }
      if (captured && landed > -0.084) {
        const c = Math.min(1, 1 + landed / 0.084);
        captured.shape.scale.set(1 + c * 0.28, 1 - c * 0.98, 1 + c * 0.28);
        if (landed >= 0 && !dust) {
          captured.shape.visible = captured.core.visible = captured.cast.visible = false;
          dust = art.crumbs(point(victim), move.color === 'w' ? 0x393341 : 0xffedca);
        }
        dust?.(landed * 1.85 + 0.03);
      }
      const impulse = landed < 0 ? 0 : Math.sin(landed * 20) * Math.exp(-landed * 7);
      art.pose(now, impulse * (captured ? 1.34 : 0.66), p.x * 0.18 * Math.sin(Math.PI * progress));
      draw();
      if (landed < (captured ? 0.39 : 0.22)) frame = requestAnimationFrame((t) => guard(() => step(t)));
      else if (next.length) {
        stop();
        sync(move.after);
        animate(next);
      } else settle();
    }
    frame = requestAnimationFrame((t) => guard(() => step(t)));
  }
  function update(state: View) {
    if (disposed) return;
    const old = view;
    view = state;
    // /legal-moves resolves separately and can arrive during the first ply.
    if (old?.fen === state.fen && old.history.length === state.history.length) {
      if (!frame) {
        mark();
        draw();
      }
      return;
    }
    const moves = frame || reduced.matches ? [] : continuation(old, state);
    if (moves.length) {
      art.markers.clear();
      onMotion(true);
      animate(moves);
    } else settle();
  }
  function hit(x: number, y: number, square: string) {
    if (!view || frame || disposed) return square;
    const { selected, legal } = view;
    const destination = (s: string) => !!selected && legal.some((move) => move.startsWith(selected + s));
    // A raised piece on the near rank must never obstruct a legal destination.
    if (destination(square)) return square;
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(((x - r.left) * 2) / r.width - 1, 1 - ((y - r.top) * 2) / r.height),
      camera,
    );
    const [top] = ray.intersectObjects([...men.values()].map((m) => m.shape));
    if (top) {
      for (const [s, m] of men)
        if (top.object.parent === m.shape && (destination(s) || legal.some((move) => move.startsWith(s))))
          return s;
    }
    return square;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    observer.disconnect();
    canvas.removeEventListener('webglcontextlost', fail);
    document.removeEventListener('visibilitychange', visibility);
    for (const button of buttons)
      for (const key of ['top', 'left', 'width', 'height', 'clip-path']) button.style.removeProperty(key);
    art.dispose();
    gl.dispose();
    if (!gl.getContext().isContextLost()) gl.forceContextLoss();
  }
  function fail() {
    if (!disposed) {
      dispose();
      onMotion(false);
      onFailure();
    }
  }
  function guard(fn: () => void) {
    try {
      fn();
    } catch {
      fail();
    }
  }
  function visibility() {
    if (frame && document.hidden) guard(settle);
  }
  const observer = new ResizeObserver(() => guard(resize));
  observer.observe(canvas);
  canvas.addEventListener('webglcontextlost', fail);
  document.addEventListener('visibilitychange', visibility);
  // The observer runs before paint, once the canvas has layout.
  return { update: (s: View) => guard(() => update(s)), hit, dispose };
}
