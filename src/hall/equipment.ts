import * as THREE from "three";
import { RoundedBoxGeometry } from "three-stdlib";
import { artwork, nameplate } from "./artwork";
import {
  CRITICAL_TEMPERATURE,
  LOOP_REST_GAIN,
  loop3Cover,
  loopZ,
  PROTECT_COLOR,
  PUMP_X,
  RACK_D,
  RACK_H,
  RACK_PLATE_H,
  RACK_PLATE_TOP,
  RACK_PLATE_W,
  RACK_SHELL,
  RACK_TOP_IDLE,
  RACK_W,
  racks,
  WARNING_TEMPERATURE,
} from "./layout";
import type { HallViewProps, Point } from "./layout";

export const flowClock = { time: { value: 0 } };

type Shape = "box" | "cylinder" | "sphere" | "panel";
type Finish = "metal" | "flat" | "decal" | "panel";
type Part = {
  matrix: THREE.Matrix4;
  color: string;
  device?: string;
  loop?: number;
};
type Batch = {
  shape: Shape;
  material: THREE.Material;
  parts: Part[];
  geometry?: THREE.BufferGeometry;
};
const ZERO: Point = [0, 0, 0];
const half = Math.PI / 2;

export type HallEquipment = {
  group: THREE.Group;
  paintTemperatures: (temperatures: Record<string, number>) => void;
  paintFocus: (loop: number | null) => void;
  stepLids: (now: number) => boolean;
  faultLamp: THREE.MeshBasicMaterial | null;
  faultHalo: THREE.MeshBasicMaterial | null;
  dispose: () => void;
};

export function buildEquipment(props: HallViewProps): HallEquipment {
  const group = new THREE.Group();
  const batches = new Map<string, Batch>();
  let buildLoop: number | undefined;
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const clear: (() => void)[] = [];
  const shell = "#8a9096",
    shellLift = "#9ea4a9",
    shellDark = "#6e747a";
  const silverLift = "#eef2f6";
  const chassisGeo = new RoundedBoxGeometry(RACK_W, RACK_H, RACK_D, 3, 0.03);
  const lidGeo = new RoundedBoxGeometry(
    RACK_W + 0.02,
    0.05,
    RACK_D + 0.02,
    2,
    0.012,
  );
  const extras: THREE.BufferGeometry[] = [chassisGeo, lidGeo];
  const geometries: Record<Shape, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 48),
    sphere: new THREE.SphereGeometry(1, 28, 20),
    panel: new THREE.PlaneGeometry(),
  };
  const steel = new THREE.MeshStandardMaterial({
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.1,
  });
  const rackBody = new THREE.MeshStandardMaterial({
    roughness: 0.94,
    metalness: 0,
    envMapIntensity: 0.02,
  });
  const rackTop = new THREE.MeshStandardMaterial({
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0,
  });
  rackTop.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       #ifdef USE_INSTANCING_COLOR
         float warnLift=smoothstep(0.18,0.55,diffuseColor.r-diffuseColor.b);
         totalEmissiveRadiance+=diffuseColor.rgb*warnLift*1.15;
       #endif`,
    );
  };
  rackTop.customProgramCacheKey = () => "rack-top-warn";
  const ink = new THREE.MeshBasicMaterial({ toneMapped: false });
  materials.push(steel, rackBody, rackTop, ink);
  const surfaces = new Map<string, THREE.Material>();
  function imageMaterial(
    key: string,
    canvas: HTMLCanvasElement,
    transparent = false,
    finish: Finish = "metal",
  ) {
    const cacheKey = finish + ":" + key;
    let m = surfaces.get(cacheKey);
    if (m) return m;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    m =
      finish === "decal"
        ? new THREE.MeshBasicMaterial({
            map,
            transparent,
            depthWrite: !transparent,
            toneMapped: false,
          })
        : new THREE.MeshStandardMaterial({
            map,
            transparent,
            depthWrite: !transparent,
            roughness:
              finish === "panel" ? 0.56 : finish === "flat" ? 0.94 : 0.88,
            metalness: 0.02,
            envMapIntensity: finish === "panel" ? 0.24 : 0.08,
          });
    surfaces.set(cacheKey, m);
    textures.push(map);
    materials.push(m);
    return m;
  }
  function marked(hex: string) {
    const key = "marked:" + hex;
    const existing = surfaces.get(key);
    if (existing) return existing;
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.16,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.08,
    });
    surfaces.set(key, m);
    materials.push(m);
    return m;
  }
  function ember() {
    const existing = surfaces.get("ember");
    if (existing) return existing;
    const m = new THREE.MeshBasicMaterial({
      color: "#e5484d",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    m.userData.halo = true;
    surfaces.set("ember", m);
    materials.push(m);
    return m;
  }
  function tubeMaterial(hex: string, glow: number) {
    const key = "tube:" + hex + ":" + glow;
    const existing = surfaces.get(key);
    if (existing) return existing;
    const m = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false });
    m.userData.glow = glow;
    surfaces.set(key, m);
    materials.push(m);
    return m;
  }
  function flowMaterial(hex: string, axis: "x" | "y" | "z", sign: number) {
    const key = "flow:" + hex + ":" + axis + ":" + sign;
    const existing = surfaces.get(key);
    if (existing) return existing;
    const m = new THREE.MeshBasicMaterial({ color: hex, toneMapped: false });
    const axisExpr =
      axis === "x" ? "vFlowPos.x" : axis === "y" ? "vFlowPos.y" : "vFlowPos.z";
    const phase =
      sign < 0
        ? `fract(${axisExpr}*1.15+uTime*0.85)`
        : `fract(${axisExpr}*1.15-uTime*0.85)`;
    const shade = "outgoingLight*=mix(0.78,1.48,dash);";
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = flowClock.time;
      shader.vertexShader =
        "varying vec3 vFlowPos;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
         vec4 flowWorld=vec4(transformed,1.0);
         #ifdef USE_INSTANCING
           flowWorld=instanceMatrix*flowWorld;
         #endif
         vFlowPos=(modelMatrix*flowWorld).xyz;`,
        );
      shader.fragmentShader =
        `varying vec3 vFlowPos;\nuniform float uTime;\n` +
        shader.fragmentShader.replace(
          "#include <opaque_fragment>",
          `float phase=${phase};
         float dash=smoothstep(0.02,0.1,phase)*smoothstep(0.4,0.16,phase);
         ${shade}
         #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => key;
    surfaces.set(key, m);
    materials.push(m);
    return m;
  }
  function instance(
    shape: Shape,
    p: Point,
    scale: Point,
    c: string,
    device?: string,
    rot: Point = ZERO,
    m: THREE.Material = steel,
  ) {
    const key = shape + "-" + m.uuid;
    let b = batches.get(key);
    if (!b) {
      b = { shape, material: m, parts: [] };
      batches.set(key, b);
    }
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale),
    );
    b.parts.push({ matrix, color: c, device, loop: buildLoop });
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    id?: string,
    lit = false,
    m?: THREE.Material,
  ) {
    instance(
      "box",
      [x, y, z],
      [w, h, d],
      c,
      id,
      ZERO,
      m ?? (lit ? ink : steel),
    );
  }
  function round(
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
    axis: "x" | "y" | "z",
    color: string,
    id?: string,
    m: THREE.Material = steel,
  ) {
    instance(
      "cylinder",
      [x, y, z],
      [r, len, r],
      color,
      id,
      axis === "x" ? [0, 0, half] : axis === "z" ? [half, 0, 0] : ZERO,
      m,
    );
  }
  function solid(
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    color: string,
    id?: string,
    m: THREE.Material = steel,
  ) {
    const key = "solid-" + geo.uuid + "-" + m.uuid;
    let b = batches.get(key);
    if (!b) {
      b = { shape: "box", material: m, parts: [], geometry: geo };
      batches.set(key, b);
    }
    b.parts.push({
      matrix: new THREE.Matrix4().setPosition(x, y, z),
      color,
      device: id,
      loop: buildLoop,
    });
  }
  function shadow(x: number, z: number, w: number, d: number) {
    let m = surfaces.get("contact");
    if (!m) {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 64;
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(0,0,0,.55)");
      grad.addColorStop(0.42, "rgba(0,0,0,.22)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      m = imageMaterial("contact", c, true, "decal");
    }
    instance(
      "panel",
      [x + 0.06, 0.125, z + 0.1],
      [w, d, 1],
      "#ffffff",
      undefined,
      [-half, 0, 0],
      m,
    );
  }
  const frontMat = imageMaterial("rack-front", artwork("front"), false, "flat");
  const rearMat = imageMaterial("rack-rear", artwork("rear"), false, "flat");
  for (const mat of [frontMat, rearMat]) {
    mat.polygonOffset = true;
    mat.polygonOffsetFactor = -2;
    mat.polygonOffsetUnits = -2;
  }
  for (const rack of racks) {
    const { x, z, id } = rack;
    const y = RACK_H / 2;
    shadow(x, z, 1.35, 1.7);
    buildLoop = rack.loop;
    solid(chassisGeo, x, y, z, RACK_SHELL, id, rackBody);
    solid(lidGeo, x, RACK_H + 0.015, z, RACK_TOP_IDLE, id, rackTop);
    instance(
      "panel",
      [x, y, z + RACK_D / 2 + 0.016],
      [RACK_W * 0.84, RACK_H * 0.82, 1],
      "#ffffff",
      id,
      ZERO,
      frontMat,
    );
    instance(
      "panel",
      [x, y, z - RACK_D / 2 - 0.016],
      [RACK_W * 0.84, RACK_H * 0.82, 1],
      "#ffffff",
      id,
      [0, Math.PI, 0],
      rearMat,
    );
    const plate = imageMaterial("rack-id-" + id, nameplate(id), false, "decal");
    plate.polygonOffset = true;
    plate.polygonOffsetFactor = -4;
    plate.polygonOffsetUnits = -4;
    plate.userData.plate = true;
    instance(
      "panel",
      [x, RACK_PLATE_TOP - RACK_PLATE_H / 2, z + RACK_D / 2 + 0.03],
      [RACK_PLATE_W, RACK_PLATE_H, 1],
      "#ffffff",
      id,
      ZERO,
      plate,
    );
    buildLoop = undefined;
  }

  let faultLamp: THREE.MeshBasicMaterial | null = null;
  let faultHalo: THREE.MeshBasicMaterial | null = null;
  for (let row = 0; row < 4; row++) {
    const z = loopZ(row),
      id = "P" + (row + 1),
      stopped = row === 2 && props.pumpStopped;
    const px = PUMP_X,
      pz = z - 0.12;
    const fault = stopped ? marked("#e5484d") : steel;
    const end = stopped ? marked("#c43238") : steel;
    const nose = stopped ? marked("#f07174") : steel;
    shadow(px, pz, 1.8, 1.5);
    buildLoop = row + 1;
    box(px, 0.16, pz, 1.4, 0.1, 0.92, "#3a3e42", id);
    round(
      px - 0.22,
      0.44,
      pz,
      0.2,
      0.72,
      "x",
      stopped ? "#ffffff" : shell,
      id,
      fault,
    );
    round(
      px - 0.58,
      0.44,
      pz,
      0.14,
      0.06,
      "x",
      stopped ? "#ffffff" : shellDark,
      id,
      end,
    );
    round(
      px + 0.28,
      0.42,
      pz,
      0.26,
      0.3,
      "x",
      stopped ? "#ffffff" : shell,
      id,
      fault,
    );
    round(
      px + 0.46,
      0.42,
      pz,
      0.13,
      0.06,
      "x",
      stopped ? "#ffffff" : shellLift,
      id,
      nose,
    );
    box(
      px - 0.22,
      0.7,
      pz,
      0.24,
      0.08,
      0.18,
      stopped ? "#ffffff" : shellDark,
      id,
      stopped,
      end,
    );
    if (stopped) {
      faultLamp = new THREE.MeshBasicMaterial({
        color: "#e5484d",
        toneMapped: false,
      });
      materials.push(faultLamp);
    }
    box(
      px - 0.22,
      0.75,
      pz + 0.1,
      0.07,
      0.028,
      0.012,
      stopped ? "#ffffff" : "#3ddc84",
      id,
      true,
      stopped ? (faultLamp ?? undefined) : undefined,
    );
    if (stopped) {
      const glow = ember();
      faultHalo = glow as THREE.MeshBasicMaterial;
      round(px - 0.22, 0.44, pz, 0.25, 0.76, "x", "#ffffff", id, glow);
      round(px - 0.58, 0.44, pz, 0.175, 0.09, "x", "#ffffff", id, glow);
      round(px + 0.28, 0.42, pz, 0.31, 0.34, "x", "#ffffff", id, glow);
      round(px + 0.46, 0.42, pz, 0.165, 0.09, "x", "#ffffff", id, glow);
      box(px - 0.22, 0.7, pz, 0.3, 0.12, 0.24, "#ffffff", id, false, glow);
    }
    if (props.showLoops) {
      const pipeZ = z + 0.98;
      const live = !stopped;
      const supplyHex = live ? "#35b7ff" : "#4a555c";
      const returnHex = live ? "#ff6a3c" : "#5a453e";
      const supplyJoint = tubeMaterial(supplyHex, live ? 1 : 0);
      const returnJoint = tubeMaterial(returnHex, live ? 1 : 0);
      const stream = (
        x: number,
        y: number,
        z0: number,
        r: number,
        len: number,
        axis: "x" | "y" | "z",
        hex: string,
        sign: number,
        device?: string,
      ) => {
        const mat = live ? flowMaterial(hex, axis, sign) : tubeMaterial(hex, 0);
        round(x, y, z0, r, len, axis, "#ffffff", device, mat);
      };
      const joint = (
        x: number,
        y: number,
        z0: number,
        r: number,
        mat: THREE.Material,
        device?: string,
      ) => {
        instance("sphere", [x, y, z0], [r, r, r], "#ffffff", device, ZERO, mat);
      };
      const deck = 0.185;
      const spanZ = Math.abs(pipeZ - pz);
      stream(
        px + 0.2,
        deck,
        (pz + pipeZ) / 2,
        0.06,
        spanZ,
        "z",
        supplyHex,
        1,
        id,
      );
      joint(px + 0.2, deck, pipeZ, 0.066, supplyJoint, id);
      const start = px + 0.2,
        end = 6.55;
      stream(
        (start + end) / 2,
        deck,
        pipeZ,
        0.06,
        end - start,
        "x",
        supplyHex,
        1,
      );
      joint(end, deck, pipeZ, 0.062, supplyJoint);
      for (let i = 0; i < 10; i++) {
        const rx = racks[row * 10 + i].x;
        const supplyPort = z + RACK_D / 2 + 0.015;
        stream(
          rx,
          deck,
          (pipeZ + supplyPort) / 2,
          0.02,
          Math.abs(pipeZ - supplyPort),
          "z",
          supplyHex,
          -1,
        );
      }
      const inlet = px + 0.55,
        returnZ = z + 1.32;
      stream(
        inlet,
        deck,
        (pz + returnZ) / 2,
        0.055,
        Math.abs(returnZ - pz),
        "z",
        returnHex,
        -1,
        id,
      );
      joint(inlet, deck, returnZ, 0.06, returnJoint, id);
      stream(
        (inlet + end) / 2,
        deck,
        returnZ,
        0.055,
        end - inlet,
        "x",
        returnHex,
        -1,
      );
      joint(end, deck, returnZ, 0.056, returnJoint);
      for (let i = 0; i < 10; i++) {
        const branch = racks[row * 10 + i].x + 0.14;
        const returnPort = z + RACK_D / 2 + 0.015;
        stream(
          branch,
          deck,
          (returnZ + returnPort) / 2,
          0.02,
          Math.abs(returnZ - returnPort),
          "z",
          returnHex,
          1,
        );
      }
    }
    if (props.showLabels) {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 100;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = row === 2 && props.inferred ? "#e6c84a" : "#9aa0a6";
      ctx.font = "bold 60px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("L0" + (row + 1), 123, 51);
      const m = imageMaterial("L" + row, canvas, true, "decal");
      const rot: Point = [-half, 0, Math.PI / 2];
      instance(
        "panel",
        [6.65, 0.13, z],
        [1.09, 0.45, 1],
        "#ffffff",
        undefined,
        rot,
        m,
      );
      instance(
        "panel",
        [-7.29, 0.13, z],
        [1.09, 0.45, 1],
        "#ffffff",
        undefined,
        rot,
        m,
      );
    }
    buildLoop = undefined;
  }

  let shellMesh: THREE.InstancedMesh | null = null;
  let lidMesh: THREE.InstancedMesh | null = null;
  for (const batch of batches.values()) {
    const geo = batch.geometry ?? geometries[batch.shape];
    const mesh = new THREE.InstancedMesh(
      geo,
      batch.material,
      batch.parts.length,
    );
    const ids: (string | undefined)[] = [];
    const baseColors: THREE.Color[] = [];
    const loops: (number | undefined)[] = [];
    batch.parts.forEach((p, i) => {
      const color = new THREE.Color(p.color);
      mesh.setMatrixAt(i, p.matrix);
      mesh.setColorAt(i, color);
      baseColors.push(color);
      loops.push(p.loop);
      ids.push(p.device);
    });
    mesh.userData.deviceIds = ids;
    mesh.userData.baseColors = baseColors;
    mesh.userData.loops = loops;
    mesh.castShadow =
      !batch.material.transparent && !batch.material.userData.halo;
    if (batch.material.userData.halo) mesh.renderOrder = 2;
    if (
      batch.material === frontMat ||
      batch.material === rearMat ||
      batch.material.userData.plate
    )
      mesh.renderOrder = 1;
    mesh.computeBoundingSphere();
    group.add(mesh);
    clear.push(() => mesh.dispose());
    if (batch.geometry === chassisGeo) shellMesh = mesh;
    if (batch.geometry === lidGeo) lidMesh = mesh;
  }
  if (!shellMesh || !lidMesh) throw new Error("Rack shell was not built");
  const rackShell = shellMesh;
  const rackLid = lidMesh;
  const tweens = new Map<number, number>();
  const seen = new Map<string, number | undefined>();
  let primed = false;
  let focus: number | null = null;
  let lastTemperatures: Record<string, number> = {};
  const warnLid = new THREE.Color("#ffe000");
  const criticalLid = new THREE.Color("#e5484d");
  const scratch = new THREE.Color();
  const motion = () =>
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gain = (loop?: number) =>
    focus != null && loop != null && loop !== focus ? LOOP_REST_GAIN : 1;
  const applyDim = () => {
    group.traverse((obj) => {
      const mesh = obj as THREE.InstancedMesh;
      const base = mesh.userData.baseColors as THREE.Color[] | undefined;
      const loops = mesh.userData.loops as (number | undefined)[] | undefined;
      if (!base || !loops || mesh === rackShell || mesh === rackLid) return;
      loops.forEach((loop, index) => {
        scratch.copy(base[index]).multiplyScalar(gain(loop));
        mesh.setColorAt(index, scratch);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  };
  const paintTemperatures = (temperatures: Record<string, number>) => {
    lastTemperatures = temperatures;
    const body = new THREE.Color();
    const top = new THREE.Color();
    racks.forEach((rack, index) => {
      const reading = temperatures[rack.id];
      const prior = seen.get(rack.id);
      const crossed =
        primed &&
        reading !== undefined &&
        reading >= CRITICAL_TEMPERATURE &&
        prior !== undefined &&
        prior >= WARNING_TEMPERATURE &&
        prior < CRITICAL_TEMPERATURE &&
        motion();
      seen.set(rack.id, reading);
      body.set(RACK_SHELL).multiplyScalar(gain(rack.loop));
      rackShell.setColorAt(index, body);
      if (reading === undefined || reading < CRITICAL_TEMPERATURE)
        tweens.delete(index);
      else if (crossed) tweens.set(index, 0);
      if (tweens.has(index)) return;
      if (reading === undefined || reading < WARNING_TEMPERATURE)
        top.set(RACK_TOP_IDLE);
      else if (reading >= CRITICAL_TEMPERATURE) top.set(criticalLid);
      else top.set(warnLid);
      top.multiplyScalar(gain(rack.loop));
      rackLid.setColorAt(index, top);
    });
    primed = true;
    if (rackShell.instanceColor) rackShell.instanceColor.needsUpdate = true;
    if (rackLid.instanceColor) rackLid.instanceColor.needsUpdate = true;
  };
  const paintFocus = (loop: number | null) => {
    focus = loop;
    applyDim();
    paintTemperatures(lastTemperatures);
  };
  const stepLids = (now: number) => {
    if (tweens.size === 0) return false;
    for (const [index, start] of tweens) {
      const began = start || now;
      if (!start) tweens.set(index, now);
      const t = Math.min(1, (now - began) / 300);
      const eased = 1 - (1 - t) * (1 - t);
      scratch
        .copy(warnLid)
        .lerp(criticalLid, eased)
        .multiplyScalar(gain(racks[index].loop));
      rackLid.setColorAt(index, scratch);
      if (t >= 1) {
        scratch.copy(criticalLid).multiplyScalar(gain(racks[index].loop));
        rackLid.setColorAt(index, scratch);
        tweens.delete(index);
      }
    }
    if (rackLid.instanceColor) rackLid.instanceColor.needsUpdate = true;
    return tweens.size > 0;
  };
  paintTemperatures(props.temperatures);
  return {
    group,
    paintTemperatures,
    paintFocus,
    stepLids,
    faultLamp,
    faultHalo,
    dispose: () => {
      Object.values(geometries).forEach((g) => g.dispose());
      extras.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      clear.forEach((f) => f());
    },
  };
}

export function buildFrames(
  props: Pick<HallViewProps, "selection" | "protecting" | "inferred">,
) {
  const group = new THREE.Group();
  const materials: THREE.Material[] = [];
  const clear: (() => void)[] = [];
  const thickness = 0.02;
  function bar(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    order = 3,
  ) {
    const geom = new THREE.BoxGeometry(w, h, d);
    const over = order > 3;
    const mat = new THREE.MeshBasicMaterial({
      color,
      toneMapped: false,
      transparent: over,
      depthWrite: true,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = order;
    mesh.raycast = () => {};
    group.add(mesh);
    materials.push(mat);
    clear.push(() => geom.dispose());
  }
  function rect(
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    color: string,
    dashed: boolean,
    order = 3,
    weight = thickness,
  ) {
    const x0 = x - w / 2,
      x1 = x + w / 2,
      z0 = z - d / 2,
      z1 = z + d / 2;
    const edge = (ax: number, az: number, bx: number, bz: number) => {
      const dx = bx - ax,
        dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len,
        uz = dz / len;
      const dash = dashed ? 0.28 : len;
      const gap = dashed ? 0.16 : 0;
      let cursor = 0;
      while (cursor < len - 0.001) {
        const seg = Math.min(dash, len - cursor);
        const mx = ax + ux * (cursor + seg / 2);
        const mz = az + uz * (cursor + seg / 2);
        const alongX = Math.abs(dx) >= Math.abs(dz);
        bar(
          mx,
          y,
          mz,
          alongX ? seg : weight,
          weight,
          alongX ? weight : seg,
          color,
          order,
        );
        cursor += seg + gap;
        if (!dashed) break;
      }
    };
    edge(x0, z0, x1, z0);
    edge(x1, z0, x1, z1);
    edge(x1, z1, x0, z1);
    edge(x0, z1, x0, z0);
  }
  function shield(
    x: number,
    z: number,
    w: number,
    d: number,
    y0: number,
    y1: number,
    color: string,
  ) {
    const lip = 0.03;
    const topMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const wallMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    materials.push(topMat, wallMat);
    const place = (mesh: THREE.Mesh) => {
      mesh.renderOrder = 2;
      mesh.raycast = () => {};
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      clear.push(() => mesh.geometry.dispose());
    };
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(w - lip * 2, d - lip * 2),
      topMat,
    );
    top.rotation.x = -Math.PI / 2;
    top.position.set(x, y1 - 0.02, z);
    place(top);
    const height = y1 - y0 - lip * 2;
    const mid = (y0 + y1) / 2;
    const wall = (px: number, pz: number, width: number, alongZ: boolean) => {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        wallMat,
      );
      if (alongZ) mesh.rotation.y = Math.PI / 2;
      mesh.position.set(px, mid, pz);
      place(mesh);
    };
    wall(x, z - d / 2 + lip, w - lip * 2, false);
    wall(x, z + d / 2 - lip, w - lip * 2, false);
    wall(x - w / 2 + lip, z, d - lip * 2, true);
    wall(x + w / 2 - lip, z, d - lip * 2, true);
  }
  function wireBox(
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    y0: number,
    color: string,
    order = 3,
  ) {
    const y1 = y0 + h;
    const mid = y0 + h / 2;
    bar(x, y0, z - d / 2, w, thickness, thickness, color, order);
    bar(x, y0, z + d / 2, w, thickness, thickness, color, order);
    bar(x - w / 2, y0, z, thickness, thickness, d, color, order);
    bar(x + w / 2, y0, z, thickness, thickness, d, color, order);
    bar(x, y1, z - d / 2, w, thickness, thickness, color, order);
    bar(x, y1, z + d / 2, w, thickness, thickness, color, order);
    bar(x - w / 2, y1, z, thickness, thickness, d, color, order);
    bar(x + w / 2, y1, z, thickness, thickness, d, color, order);
    bar(x - w / 2, mid, z - d / 2, thickness, h, thickness, color, order);
    bar(x + w / 2, mid, z - d / 2, thickness, h, thickness, color, order);
    bar(x + w / 2, mid, z + d / 2, thickness, h, thickness, color, order);
    bar(x - w / 2, mid, z + d / 2, thickness, h, thickness, color, order);
  }
  const selectedRack = racks.find((rack) => rack.id === props.selection);
  if (selectedRack)
    wireBox(
      selectedRack.x,
      selectedRack.z,
      RACK_W + 0.06,
      RACK_H + 0.05,
      RACK_D + 0.06,
      0.01,
      "#f4f6f7",
      5,
    );
  const pump = /^P([1-4])$/.exec(props.selection ?? "");
  if (pump) {
    const row = Number(pump[1]) - 1;
    wireBox(PUMP_X, loopZ(row) - 0.12, 1.24, 0.78, 1.05, 0.08, "#f4f6f7", 5);
  }
  if (props.inferred) {
    const z = loopZ(2);
    if (props.protecting) {
      const { x, w, d, y0, y1 } = loop3Cover;
      wireBox(x, z, w, y1 - y0, d, y0, PROTECT_COLOR);
      shield(x, z, w, d, y0, y1, PROTECT_COLOR);
    } else {
      rect(0.63, z, 12.05, 2.03, 0.225, "#fff200", true);
      rect(0.63, z, 11.95, 1.76, RACK_H + 0.215, "#fff200", true);
    }
  }
  return {
    group,
    dispose: () => {
      materials.forEach((material) => material.dispose());
      clear.forEach((dispose) => dispose());
    },
  };
}
