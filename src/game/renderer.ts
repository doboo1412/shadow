import * as THREE from 'three';
import type { Chapter } from './levels';
import type { Point } from './math';
import { SHADOW_ANCHOR } from './math';
import { STAGE_BOUNDS } from './movement';

export type RenderState = {
  lamp: Point;
  shadow: Point;
  activeIndex: number;
  trail?: Point[];
  trailIndex?: number;
  shadowVisible: boolean;
  elapsed: number;
};

type TargetVisual = { halo: THREE.Mesh; ring: THREE.Mesh; core: THREE.Mesh; point: Point };

const color = {
  ink: 0x0a1116,
  floor: 0x101b21,
  line: 0x6ab9ad,
  teal: 0x83e5d3,
  amber: 0xf1bf68,
  paper: 0xe3ddc9,
  danger: 0xd87556,
};

function point3(point: Point, aspect: number, z = 0): THREE.Vector3 {
  return new THREE.Vector3(point.x - 0.5, aspect * (0.5 - point.y), z);
}

function circleMesh(radius: number, material: THREE.Material, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 44), material);
  mesh.position.z = z;
  return mesh;
}

function addShape(group: THREE.Group, points: Point[], aspect: number, material: THREE.Material, z = 0): THREE.Mesh {
  const shape = new THREE.Shape();
  points.forEach((point, index) => {
    const x = point.x - 0.5;
    const y = aspect * (0.5 - point.y);
    if (index === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
  mesh.position.z = z;
  group.add(mesh);
  return mesh;
}

function disposeGroup(group: THREE.Group): void {
  for (const object of [...group.children]) {
    group.remove(object);
    object.traverse((item) => {
      if (item instanceof THREE.Mesh || item instanceof THREE.Line || item instanceof THREE.Points) {
        item.geometry.dispose();
        const materials = Array.isArray(item.material) ? item.material : [item.material];
        materials.forEach((material) => material.dispose());
      }
    });
  }
}

export class ThreeStage {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 8);
  private readonly root = new THREE.Group();
  private readonly level = new THREE.Group();
  private readonly dynamics = new THREE.Group();
  private readonly frame: THREE.Mesh[] = [];
  private readonly targetVisuals: TargetVisual[] = [];
  private readonly trailLine: THREE.Line;
  private readonly trailMaterial: THREE.LineDashedMaterial;
  private readonly shadowFill: THREE.Mesh;
  private readonly shadowGeometry: THREE.BufferGeometry;
  private readonly shadowEdges: THREE.LineLoop;
  private readonly shadowEdgeGeometry: THREE.BufferGeometry;
  private readonly beam: THREE.Mesh;
  private readonly beamGeometry = new THREE.BufferGeometry();
  private readonly lamp: THREE.Group;
  private readonly lampGlow: THREE.Mesh;
  private lampOrbit!: THREE.LineLoop;
  private readonly puppet: THREE.Group;
  private readonly aspect: number;
  private resizeObserver: ResizeObserver;
  private animation = 0;
  private lastShadow?: Point;
  private trailPath?: Point[];
  private trailIndex = 0;
  private readonly tipMarker: THREE.Mesh;
  private state: RenderState = { lamp: { x: 0.68, y: 0.2 }, shadow: { x: 0.19, y: 0.62 }, activeIndex: 0, shadowVisible: true, elapsed: 0 };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onContextLost: () => void) {
    const rect = canvas.getBoundingClientRect();
    this.aspect = rect.width > 0 ? rect.height / rect.width : 1.3;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    this.renderer.setClearColor(color.ink, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(this.root);
    this.root.add(this.level, this.dynamics);
    this.camera.position.set(0, 0, 4);
    this.camera.lookAt(0, 0, 0);

    this.makeBackdrop();
    this.makeOrbit();
    this.puppet = this.makePuppet();
    this.root.add(this.puppet);

    const glowMaterial = new THREE.MeshBasicMaterial({ color: color.amber, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending });
    this.lampGlow = circleMesh(0.09, glowMaterial, 0.2);
    this.lamp = new THREE.Group();
    const lampHalo = circleMesh(0.034, new THREE.MeshBasicMaterial({ color: color.amber, transparent: true, opacity: 0.13, depthWrite: false }), 0.22);
    const lampOuter = circleMesh(0.020, new THREE.MeshBasicMaterial({ color: 0x7d5931 }), 0.24);
    const lampBody = circleMesh(0.014, new THREE.MeshBasicMaterial({ color: color.amber }), 0.25);
    const lampCore = circleMesh(0.005, new THREE.MeshBasicMaterial({ color: 0xfff2d2 }), 0.26);
    this.lamp.add(lampHalo, lampOuter, lampBody, lampCore);
    this.root.add(this.lampGlow, this.lamp);

    const beamMaterial = new THREE.MeshBasicMaterial({ color: color.amber, transparent: true, opacity: 0.065, side: THREE.DoubleSide, depthWrite: false });
    this.beam = new THREE.Mesh(this.beamGeometry, beamMaterial);
    this.beam.position.z = 0.08;
    this.root.add(this.beam);

    this.shadowGeometry = new THREE.BufferGeometry();
    const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x07131b, transparent: true, opacity: 0.96, side: THREE.DoubleSide, depthWrite: false });
    this.shadowFill = new THREE.Mesh(this.shadowGeometry, shadowMaterial);
    this.shadowFill.position.z = 0.14;
    this.shadowEdgeGeometry = new THREE.BufferGeometry();
    this.shadowEdges = new THREE.LineLoop(this.shadowEdgeGeometry, new THREE.LineBasicMaterial({ color: 0x70c3b7, transparent: true, opacity: 0.48 }));
    this.shadowEdges.position.z = 0.15;
    this.root.add(this.shadowFill, this.shadowEdges);

    this.tipMarker = circleMesh(0.007, new THREE.MeshBasicMaterial({ color: 0xffe6a9 }), 0.21);
    this.root.add(this.tipMarker);
    this.trailMaterial = new THREE.LineDashedMaterial({ color: 0xffd385, dashSize: 0.014, gapSize: 0.006, transparent: true, opacity: 0.95 });
    this.trailLine = new THREE.Line(new THREE.BufferGeometry(), this.trailMaterial);
    this.trailLine.position.z = 0.17;
    this.root.add(this.trailLine);

    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestored);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas.parentElement ?? this.canvas);
    this.resize();
    this.animate();
  }

  setLevel(chapter: Chapter, targets = chapter.targets): void {
    disposeGroup(this.level);
    this.targetVisuals.length = 0;
    const pathPoints = [SHADOW_ANCHOR, ...targets];
    const vectors = pathPoints.map((point) => point3(point, this.aspect, 0.06));
    const curve = new THREE.CatmullRomCurve3(vectors, false, 'centripetal', 0.1);
    const groove = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(48, targets.length * 24), 0.026, 7, false),
      new THREE.MeshBasicMaterial({ color: 0x294a4a, transparent: true, opacity: 0.58, depthWrite: false }),
    );
    this.level.add(groove);
    const route = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(curve.getPoints(Math.max(42, targets.length * 22))),
      new THREE.LineDashedMaterial({ color: 0x73b6aa, dashSize: 0.012, gapSize: 0.018, transparent: true, opacity: 0.39 }),
    );
    route.computeLineDistances();
    route.position.z = 0.072;
    this.level.add(route);

    targets.forEach((point) => {
      const halo = circleMesh(0.076, new THREE.MeshBasicMaterial({ color: color.teal, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }), 0.075);
      const ring = circleMesh(0.052, new THREE.MeshBasicMaterial({ color: 0x294944 }), 0.09);
      const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.038, 0.045, 42), new THREE.MeshBasicMaterial({ color: 0x658980, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
      ringInner.position.z = 0.1;
      const core = circleMesh(0.010, new THREE.MeshBasicMaterial({ color: 0x8fbab0, transparent: true, opacity: 0.78 }), 0.11);
      const group = new THREE.Group();
      group.position.copy(point3(point, this.aspect));
      group.add(halo, ring, ringInner, core);
      this.level.add(group);
      this.targetVisuals.push({ halo, ring, core, point });
    });

    for (const [start, end] of chapter.hazards) {
      const points = [point3(start, this.aspect, 0.12), point3(end, this.aspect, 0.12)];
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: color.danger, transparent: true, opacity: 0.85 }));
      this.level.add(line);
      const glow = new THREE.Line(geometry.clone(), new THREE.LineBasicMaterial({ color: color.danger, transparent: true, opacity: 0.15 }));
      glow.scale.set(1, 1, 1);
      this.level.add(glow);
    }
  }

  update(state: RenderState): void {
    this.state = state;
    const lampPosition = point3(state.lamp, this.aspect, 0.22);
    this.lamp.position.copy(lampPosition);
    this.lampGlow.position.set(lampPosition.x, lampPosition.y, 0.19);
    this.puppet.position.z = 0.18 + Math.sin(state.elapsed * 1.2) * 0.003;
    if (state.shadowVisible && (!this.shadowFill.visible || this.lastShadow !== state.shadow)) {
      this.updateBeam(state.lamp, state.shadow);
      this.updateShadow(state.shadow);
      this.tipMarker.position.copy(point3(state.shadow, this.aspect, 0.21));
      this.lastShadow = state.shadow;
    }
    this.tipMarker.visible = state.shadowVisible;
    this.beam.visible = state.shadowVisible;
    this.shadowFill.visible = state.shadowVisible;
    this.shadowEdges.visible = state.shadowVisible;
    this.trailLine.visible = !!state.trail;
    if (state.trail && state.trailIndex !== undefined) {
      this.updateTrail(state.trail, state.trailIndex, state.shadow);
    }
    this.targetVisuals.forEach((target, index) => {
      const active = index === state.activeIndex;
      const done = index < state.activeIndex;
      const pulse = 1 + Math.sin(state.elapsed * 3.4) * 0.05;
      target.halo.scale.setScalar(active ? pulse : 0.75);
      const haloMaterial = target.halo.material as THREE.MeshBasicMaterial;
      const ringMaterial = target.ring.material as THREE.MeshBasicMaterial;
      const coreMaterial = target.core.material as THREE.MeshBasicMaterial;
      haloMaterial.opacity = active ? 0.2 + Math.sin(state.elapsed * 4) * 0.045 : done ? 0.04 : 0.035;
      ringMaterial.color.setHex(active ? 0x36675f : done ? 0x35554e : 0x263b3e);
      const ringInner = target.ring.parent?.children[2] as THREE.Mesh | undefined;
      if (ringInner?.material instanceof THREE.MeshBasicMaterial) {
        ringInner.material.color.setHex(active ? color.teal : done ? 0x78bfb1 : 0x56736e);
        ringInner.material.opacity = active ? 0.95 : done ? 0.72 : 0.43;
      }
      coreMaterial.color.setHex(active ? 0xd7fff4 : done ? 0x9ae0d2 : 0x73978f);
      target.core.scale.setScalar(active ? pulse : 0.8);
    });
  }

  dispose(): void {
    cancelAnimationFrame(this.animation);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestored);
    this.renderer.dispose();
  }

  private readonly contextLost = (event: Event): void => {
    event.preventDefault();
    this.onContextLost();
  };

  private readonly contextRestored = (): void => {
    this.resize();
    this.onContextLost();
  };

  private resize(): void {
    const host = this.canvas.parentElement ?? this.canvas;
    const rect = host.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const aspect = rect.height / rect.width;
    this.root.scale.y = aspect / this.aspect;
    this.camera.left = -0.5;
    this.camera.right = 0.5;
    this.camera.top = aspect / 2;
    this.camera.bottom = -aspect / 2;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(rect.width, rect.height, false);
    this.renderer.render(this.scene, this.camera);
  }

  private makeBackdrop(): void {
    const aspect = this.aspect;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, aspect), new THREE.MeshBasicMaterial({ color: color.floor }));
    floor.position.z = -0.3;
    this.root.add(floor);
    const curtainMaterial = new THREE.MeshBasicMaterial({ color: 0x17232a, transparent: true, opacity: 0.75, side: THREE.DoubleSide });
    addShape(this.root, [{ x: 0, y: 0 }, { x: 0.16, y: 0 }, { x: 0.2, y: 0.14 }, { x: 0.15, y: 0.28 }, { x: 0.21, y: 0.42 }, { x: 0, y: 0.45 }], aspect, curtainMaterial, -0.18);
    addShape(this.root, [{ x: 1, y: 0 }, { x: 0.84, y: 0 }, { x: 0.8, y: 0.14 }, { x: 0.85, y: 0.28 }, { x: 0.79, y: 0.42 }, { x: 1, y: 0.45 }], aspect, curtainMaterial.clone(), -0.18);
    const { left, right, top, bottom } = STAGE_BOUNDS;
    const stageEdge = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        point3({ x: left, y: top }, aspect), point3({ x: right, y: top }, aspect),
        point3({ x: right, y: bottom }, aspect), point3({ x: left, y: bottom }, aspect),
      ]),
      new THREE.LineBasicMaterial({ color: 0xc28a5c, transparent: true, opacity: 0.44 }),
    );
    this.root.add(stageEdge);
    const dustPoints: THREE.Vector3[] = [];
    let seed = 1984;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let index = 0; index < 54; index += 1) {
      dustPoints.push(point3({ x: 0.07 + random() * 0.86, y: 0.08 + random() * 0.84 }, aspect, -0.09));
    }
    const dust = new THREE.Points(new THREE.BufferGeometry().setFromPoints(dustPoints), new THREE.PointsMaterial({ color: 0xc8c1ad, size: 0.0022, transparent: true, opacity: 0.29, sizeAttenuation: false }));
    this.root.add(dust);

    const floorLines: THREE.Vector3[][] = [];
    for (let index = 0; index < 6; index += 1) {
      const y = 0.47 + index * 0.087;
      floorLines.push([point3({ x: 0.02, y }, aspect, -0.08), point3({ x: 0.98, y: y - 0.015 }, aspect, -0.08)]);
    }
    floorLines.forEach((linePoints) => this.root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePoints), new THREE.LineBasicMaterial({ color: 0x47605e, transparent: true, opacity: 0.09 }))));
    this.frame.push(floor);
  }

  private makeOrbit(): void {
    const points: THREE.Vector3[] = [];
    for (let index = 0; index < 97; index += 1) {
      const angle = (index / 96) * Math.PI * 2;
      points.push(point3({ x: 0.5 + Math.cos(angle) * 0.33, y: 0.245 + Math.sin(angle) * 0.205 }, this.aspect, 0.04));
    }
    this.lampOrbit = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineDashedMaterial({ color: color.amber, dashSize: 0.009, gapSize: 0.016, transparent: true, opacity: 0.4 }));
    this.lampOrbit.computeLineDistances();
    this.root.add(this.lampOrbit);
    const anchor = point3(SHADOW_ANCHOR, this.aspect, 0.02);
    const guide = new THREE.Mesh(new THREE.RingGeometry(0.265, 0.268, 70), new THREE.MeshBasicMaterial({ color: 0x3d6060, transparent: true, opacity: 0.14, side: THREE.DoubleSide }));
    guide.position.set(anchor.x, anchor.y, 0.025);
    this.root.add(guide);
  }

  private makePuppet(): THREE.Group {
    const group = new THREE.Group();
    group.position.copy(point3(SHADOW_ANCHOR, this.aspect, 0.18));
    const paper = new THREE.MeshBasicMaterial({ color: color.paper, side: THREE.DoubleSide });
    const shade = new THREE.MeshBasicMaterial({ color: 0xb9b39f, side: THREE.DoubleSide });
    const light = new THREE.MeshBasicMaterial({ color: 0xf5e9ce, side: THREE.DoubleSide });
    const shape = (points: Array<[number, number]>, material: THREE.Material, z: number) => {
      const geometry = new THREE.BufferGeometry();
      const vertices: number[] = [];
      points.forEach(([x, y]) => vertices.push(x, y * this.aspect, z));
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geometry.setIndex([0, 1, 2]);
      geometry.computeVertexNormals();
      group.add(new THREE.Mesh(geometry, material));
    };
    shape([[-0.035, 0.012], [0.006, 0.11], [0.027, 0.016]], light, 0.01);
    shape([[0.006, 0.11], [0.027, 0.016], [0.064, 0.051]], paper, 0.015);
    shape([[-0.035, 0.012], [-0.073, 0.039], [-0.04, -0.006]], paper, 0.02);
    shape([[-0.073, 0.039], [-0.04, -0.006], [0.006, -0.024]], shade, 0.025);
    shape([[0.027, 0.016], [0.064, 0.051], [0.052, -0.003]], shade, 0.03);
    shape([[0.006, 0.11], [-0.006, 0.135], [0.013, 0.104]], light, 0.035);
    const eye = circleMesh(0.004, new THREE.MeshBasicMaterial({ color: 0x1b2b30 }), 0.04);
    eye.position.set(0.009, 0.076 * this.aspect, 0.04);
    group.add(eye);
    const groundShadow = circleMesh(0.052, new THREE.MeshBasicMaterial({ color: 0x03090e, transparent: true, opacity: 0.48 }), -0.015);
    groundShadow.scale.set(1.25, 0.42, 1);
    groundShadow.position.y = -0.008 * this.aspect;
    group.add(groundShadow);
    return group;
  }

  private updateBeam(lamp: Point, shadow: Point): void {
    const vertices = [SHADOW_ANCHOR, lamp, shadow].flatMap((point) => {
      const world = point3(point, this.aspect, 0.08);
      return [world.x, world.y, world.z];
    });
    this.beamGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    this.beamGeometry.setIndex([0, 1, 2]);
    this.beamGeometry.computeVertexNormals();
    this.beamGeometry.computeBoundingSphere();
  }

  private updateShadow(tip: Point): void {
    const start = SHADOW_ANCHOR;
    const dx = tip.x - start.x;
    const dy = tip.y - start.y;
    const length = Math.hypot(dx, dy) || 0.001;
    const nx = -dy / length;
    const ny = dx / length;
    const widths = [0.021, 0.046, 0.052, 0.038, 0.024, 0.009];
    const stations = [0, 0.13, 0.34, 0.55, 0.78, 0.93];
    const left: Point[] = [];
    const right: Point[] = [];
    stations.forEach((fraction, index) => {
      const center = { x: start.x + dx * fraction, y: start.y + dy * fraction };
      const width = widths[index] * Math.min(1.25, Math.max(0.72, length / 0.28));
      left.push({ x: center.x + nx * width, y: center.y + ny * width });
      right.unshift({ x: center.x - nx * width, y: center.y - ny * width });
    });
    const point = { x: tip.x - dx / length * 0.012, y: tip.y - dy / length * 0.012 };
    const polygon = [...left, tip, point, ...right];
    const vertices = polygon.map((item) => point3(item, this.aspect, 0).toArray()).flat();
    const indices: number[] = [];
    for (let index = 1; index < polygon.length - 1; index += 1) indices.push(0, index, index + 1);
    this.shadowGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    this.shadowGeometry.setIndex(indices);
    this.shadowGeometry.computeVertexNormals();
    this.shadowGeometry.computeBoundingSphere();

    const edgePoints = polygon.map((item) => point3(item, this.aspect, 0).toArray()).flat();
    this.shadowEdgeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(edgePoints, 3));
    this.shadowEdgeGeometry.computeBoundingSphere();
  }

  private updateTrail(points: Point[], index: number, tip: Point): void {
    // Upload the full path once. Each frame only advances its visible end.
    if (this.trailPath !== points) {
      this.trailLine.geometry.dispose();
      this.trailLine.geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => point3(p, this.aspect)));
      this.trailLine.computeLineDistances();
      this.trailPath = points;
      this.trailIndex = 0;
    }
    const geometry = this.trailLine.geometry;
    const positions = geometry.getAttribute('position');
    const write = (i: number, p: Point) => positions.setXYZ(i, p.x - 0.5, this.aspect * (0.5 - p.y), 0);
    if (index !== this.trailIndex) write(this.trailIndex, points[this.trailIndex]);
    write(index, tip);
    this.trailIndex = index;
    positions.needsUpdate = true;
    geometry.setDrawRange(0, index + 1);
  }

  private animate = (): void => {
    this.animation = requestAnimationFrame(this.animate);
    const pulse = 1 + Math.sin(this.state.elapsed * 2.4) * 0.035;
    this.lampGlow.scale.setScalar(pulse);
    this.renderer.render(this.scene, this.camera);
  };
}
