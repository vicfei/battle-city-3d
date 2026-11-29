import * as THREE from "three";
import { GRID } from "../shared/constants";
import { Cell } from "../shared/map";
import type { Snapshot } from "../shared/types";

const HALF = GRID / 2; // world span [-13, 13]
const DIR_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];

export interface TankView {
  id: number;
  kind: "player" | "basic" | "fast";
  carrier: boolean;
  active: boolean;
  x: number;
  z: number;
  dir: number;
  shield: number;
}
export interface BulletView {
  id: number;
  x: number;
  z: number;
  dir: number;
}
export interface WorldView {
  tanks: TankView[];
  bullets: BulletView[];
  powerup: { cx: number; cz: number } | null;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const COLORS = {
  player1: 0xf2c744,
  player2: 0x59b35b,
  basic: 0xc4cbd2,
  fast: 0xc4cbd2,
  carrier: 0xd9534f,
  track: 0x24262a
};

/** The three.js presentation layer: builds the world from snapshots, owns FX. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  private camBase = new THREE.Vector3(0, 34, 21.5);
  private shake = 0;

  private brickMesh: THREE.InstancedMesh;
  private steelMesh: THREE.InstancedMesh;
  private tanks = new Map<number, THREE.Group>();
  private bullets = new Map<number, THREE.Group>();
  private powerupGroup: THREE.Group | null = null;
  private baseGroup: THREE.Group;
  private particles: Particle[] = [];
  private lastTerrain = "";
  private time = 0;

  private shared = {
    bulletGeo: new THREE.SphereGeometry(0.17, 10, 10),
    bulletMat: new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
    trailGeo: new THREE.BoxGeometry(0.09, 0.09, 1.0),
    trailMat: new THREE.MeshBasicMaterial({ color: 0xffc266, transparent: true, opacity: 0.55 }),
    debrisGeo: new THREE.BoxGeometry(0.2, 0.2, 0.2),
    fireMat: new THREE.MeshBasicMaterial({ color: 0xff8a3d }),
    fireMat2: new THREE.MeshBasicMaterial({ color: 0xffd27f }),
    smokeMat: new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 1 }),
    shieldGeo: new THREE.SphereGeometry(1.45, 16, 12),
    shieldMat: new THREE.MeshBasicMaterial({ color: 0x6fd8ff, transparent: true, opacity: 0.3, depthWrite: false })
  };

  constructor(container: HTMLElement) {
    this.scene.background = new THREE.Color(0x0d1016);
    this.camera = new THREE.PerspectiveCamera(38, 16 / 10, 0.1, 200);
    this.camera.position.copy(this.camBase);
    this.camera.lookAt(0, 0, 0.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);
    this.resize();
    window.addEventListener("resize", () => this.resize());

    // lights
    this.scene.add(new THREE.HemisphereLight(0x9db4ff, 0x1c2318, 0.55));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.25);
    sun.position.set(18, 30, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -20;
    sun.shadow.camera.right = 20;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // ground, grid, border
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x20241f, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const grid = new THREE.GridHelper(GRID, GRID, 0x3a4438, 0x2b332a);
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.25;
    this.scene.add(grid);
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x3a3f44, roughness: 0.7, metalness: 0.2 });
    const borders: [number, number, number, number][] = [
      [0, -HALF - 0.6, GRID + 2.4, 1.2],
      [0, HALF + 0.6, GRID + 2.4, 1.2],
      [-HALF - 0.6, 0, 1.2, GRID + 2.4],
      [HALF + 0.6, 0, 1.2, GRID + 2.4]
    ];
    for (const [bx, bz, w, d] of borders) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, d), borderMat);
      m.position.set(bx, 0.55, bz);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // terrain instances
    this.brickMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.96, 0.85, 0.96),
      new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      GRID * GRID
    );
    this.steelMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.98, 1.0, 0.98),
      new THREE.MeshStandardMaterial({ color: 0x9aa7b0, metalness: 0.85, roughness: 0.35 }),
      GRID * GRID
    );
    this.brickMesh.castShadow = this.brickMesh.receiveShadow = true;
    this.steelMesh.castShadow = this.steelMesh.receiveShadow = true;
    this.scene.add(this.brickMesh, this.steelMesh);

    this.baseGroup = this.makeBase();
    this.scene.add(this.baseGroup);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private makeBase(): THREE.Group {
    const g = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({
      color: 0xc9a13b,
      metalness: 0.7,
      roughness: 0.35,
      emissive: 0x1f1602
    });
    const stone = new THREE.MeshStandardMaterial({ color: 0x767261, roughness: 0.8 });
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 1.9), stone);
    ped.position.y = 0.3;
    ped.castShadow = ped.receiveShadow = true;
    g.add(ped);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.95, 0.5), gold);
    body.position.y = 1.05;
    body.castShadow = true;
    g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.38), gold);
    head.position.set(0, 1.65, -0.16);
    head.castShadow = true;
    g.add(head);
    for (const w of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.6), gold);
      wing.position.set(w * 0.8, 1.25 - w * 0.09, 0.05);
      wing.rotation.z = -w * 0.42;
      wing.castShadow = true;
      g.add(wing);
    }
    g.position.set(13 - HALF, 0, 25 - HALF);
    return g;
  }

  private makeTank(color: number, carrier: boolean): THREE.Group {
    const bodyColor = carrier ? COLORS.carrier : color;
    const g = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.55, metalness: 0.25 });
    const track = new THREE.MeshStandardMaterial({ color: COLORS.track, roughness: 0.85, metalness: 0.35 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.5, 1.9), body);
    hull.position.y = 0.42;
    hull.castShadow = true;
    g.add(hull);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.16, 1.35), body);
    deck.position.y = 0.72;
    deck.castShadow = true;
    g.add(deck);
    for (const x of [-0.62, 0.62]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 1.98), track);
      t.position.set(x, 0.34, 0);
      t.castShadow = true;
      g.add(t);
    }
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.34, 16), body);
    turret.position.y = 0.94;
    turret.castShadow = true;
    g.add(turret);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.15, 10), track);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.96, -0.85);
    barrel.castShadow = true;
    g.add(barrel);

    const shield = new THREE.Mesh(this.shared.shieldGeo, this.shared.shieldMat.clone());
    shield.position.y = 0.7;
    shield.visible = false;
    g.add(shield);
    g.userData.shield = shield;

    if (carrier) {
      const light = new THREE.PointLight(0xff4444, 1.2, 5);
      light.position.y = 1.4;
      g.add(light);
      g.userData.carrierLight = light;
    }
    return g;
  }

  private makeBullet(): THREE.Group {
    const g = new THREE.Group();
    const b = new THREE.Mesh(this.shared.bulletGeo, this.shared.bulletMat);
    const trail = new THREE.Mesh(this.shared.trailGeo, this.shared.trailMat);
    trail.position.z = 0.7;
    g.add(b, trail);
    return g;
  }

  private makePowerup(): THREE.Group {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.58 : 0.24;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2 }),
      new THREE.MeshStandardMaterial({ color: 0xffd54f, emissive: 0x7a5c00, metalness: 0.6, roughness: 0.3 })
    );
    star.rotation.x = -Math.PI / 2;
    star.position.y = 1.05;
    g.add(star);
    const light = new THREE.PointLight(0xffd54f, 0.9, 5);
    light.position.y = 1.6;
    g.add(light);
    g.userData.star = star;
    return g;
  }

  /* ------------- state application ------------- */

  syncTerrain(terrain: string[]): void {
    const key = terrain.join("");
    if (key === this.lastTerrain) return;
    this.lastTerrain = key;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let nb = 0;
    let ns = 0;
    for (let z = 0; z < GRID; z++) {
      for (let x = 0; x < GRID; x++) {
        const c = terrain[z][x] === "B" ? Cell.Brick : terrain[z][x] === "S" ? Cell.Steel : Cell.Empty;
        if (c === Cell.Brick) {
          dummy.position.set(x + 0.5 - HALF, 0.43, z + 0.5 - HALF);
          dummy.rotation.y = 0;
          dummy.updateMatrix();
          this.brickMesh.setMatrixAt(nb, dummy.matrix);
          this.brickMesh.setColorAt(nb, tint.setHSL(0.045, 0.62, 0.42 + ((z * 7 + x * 3) % 7) * 0.018));
          nb++;
        } else if (c === Cell.Steel) {
          dummy.position.set(x + 0.5 - HALF, 0.5, z + 0.5 - HALF);
          dummy.updateMatrix();
          this.steelMesh.setMatrixAt(ns, dummy.matrix);
          ns++;
        }
      }
    }
    this.brickMesh.count = nb;
    this.steelMesh.count = ns;
    this.brickMesh.instanceMatrix.needsUpdate = true;
    this.steelMesh.instanceMatrix.needsUpdate = true;
    if (this.brickMesh.instanceColor) this.brickMesh.instanceColor.needsUpdate = true;
  }

  syncWorld(view: WorldView, baseAlive: boolean): void {
    // tanks
    const seen = new Set<number>();
    for (const t of view.tanks) {
      if (!t.active) continue;
      seen.add(t.id);
      let g = this.tanks.get(t.id);
      if (!g) {
        const color =
          t.kind === "player" ? (t.id === 2 ? COLORS.player2 : COLORS.player1) : COLORS[t.kind];
        g = this.makeTank(color, t.carrier);
        this.tanks.set(t.id, g);
        this.scene.add(g);
      }
      g.position.set(t.x - HALF, 0, t.z - HALF);
      g.rotation.y = DIR_YAW[t.dir] ?? 0;
      const shield = g.userData.shield as THREE.Mesh;
      shield.visible = t.shield > 0;
    }
    for (const [id, g] of this.tanks) {
      if (!seen.has(id)) {
        this.scene.remove(g);
        this.tanks.delete(id);
      }
    }
    // bullets
    const seenB = new Set<number>();
    for (const b of view.bullets) {
      seenB.add(b.id);
      let g = this.bullets.get(b.id);
      if (!g) {
        g = this.makeBullet();
        this.bullets.set(b.id, g);
        this.scene.add(g);
      }
      g.position.set(b.x - HALF, 0.85, b.z - HALF);
      g.rotation.y = DIR_YAW[b.dir] ?? 0;
    }
    for (const [id, g] of this.bullets) {
      if (!seenB.has(id)) {
        this.scene.remove(g);
        this.bullets.delete(id);
      }
    }
    // power-up
    if (view.powerup) {
      if (!this.powerupGroup) {
        this.powerupGroup = this.makePowerup();
        this.scene.add(this.powerupGroup);
      }
      this.powerupGroup.position.set(view.powerup.cx + 0.5 - HALF, 0, view.powerup.cz + 0.5 - HALF);
      this.powerupGroup.visible = true;
    } else if (this.powerupGroup) {
      this.powerupGroup.visible = false;
    }
    this.baseGroup.visible = baseAlive;
  }

  /* ------------- FX ------------- */

  burst(x: number, z: number, big: boolean): void {
    const world = new THREE.Vector3(x - HALF, 0.9, z - HALF);
    const n = big ? 26 : 14;
    for (let i = 0; i < n; i++) {
      const fire = i % 3 !== 2;
      const mat = fire ? (i % 3 === 0 ? this.shared.fireMat2 : this.shared.fireMat) : this.shared.smokeMat;
      const mesh = new THREE.Mesh(this.shared.debrisGeo, mat);
      mesh.position.copy(world);
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const r = big ? 3.5 : 2.2;
      const vel = new THREE.Vector3(Math.cos(a) * r * (0.5 + Math.random()), 2 + Math.random() * (big ? 4 : 2.5), Math.sin(a) * r * (0.5 + Math.random()));
      const maxLife = big ? 0.9 : 0.6;
      this.particles.push({ mesh, vel, life: maxLife, maxLife });
      this.scene.add(mesh);
    }
    if (big) this.shake = Math.min(1, this.shake + 0.7);
    else this.shake = Math.min(1, this.shake + 0.25);
  }

  /* ------------- frame ------------- */

  render(dt: number): void {
    this.time += dt;
    // particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.1) {
        p.mesh.position.y = 0.1;
        p.vel.set(p.vel.x * 0.4, Math.abs(p.vel.y) * 0.3, p.vel.z * 0.4);
      }
      const s = Math.max(0.05, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }
    // shield pulse + carrier blink
    for (const g of this.tanks.values()) {
      const shield = g.userData.shield as THREE.Mesh;
      if (shield.visible) {
        (shield.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.15 * Math.sin(this.time * 12);
      }
      const light = g.userData.carrierLight as THREE.PointLight | undefined;
      if (light) light.intensity = 0.6 + 0.8 * Math.abs(Math.sin(this.time * 6));
    }
    if (this.powerupGroup?.visible) {
      const star = this.powerupGroup.userData.star as THREE.Mesh;
      star.rotation.z = this.time * 1.5;
      star.position.y = 1.05 + Math.sin(this.time * 2.5) * 0.12;
    }
    // camera shake
    this.shake = Math.max(0, this.shake - dt * 1.6);
    if (this.shake > 0.001) {
      this.camera.position.set(
        this.camBase.x + (Math.random() - 0.5) * this.shake * 1.4,
        this.camBase.y + (Math.random() - 0.5) * this.shake * 0.9,
        this.camBase.z + (Math.random() - 0.5) * this.shake * 1.4
      );
    } else {
      this.camera.position.copy(this.camBase);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
