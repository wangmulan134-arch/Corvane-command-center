import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import {
  AssetLabel,
  sceneCallouts,
  separateCallouts,
  type SceneCallout,
} from "./AssetLabel";
import {
  buildEquipment,
  buildFrames,
  flowClock,
  type HallEquipment,
} from "./equipment";
import {
  cameraDirection,
  DOOR_YAW_LIMIT,
  selectedLoop,
  viewHeading,
  viewScale,
  type HallViewProps,
} from "./layout";

const [initialX, initialY, initialZ] = cameraDirection(0);

function CameraRig({
  angle,
  zoom,
  onHeading,
}: Pick<HallViewProps, "angle" | "zoom" | "onHeading">) {
  const { camera, size, gl, invalidate } = useThree();
  const report = useRef(onHeading);
  const offset = useMemo(() => new THREE.Vector3(), []);
  report.current = onHeading;
  const onChange = useCallback(
    (event?: { target?: unknown }) => {
      const controls = event?.target as
        | { object?: THREE.Object3D; target?: THREE.Vector3 }
        | undefined;
      if (!controls?.object || !controls.target) return;
      offset.copy(controls.object.position).sub(controls.target);
      report.current?.(viewHeading([offset.x, offset.y, offset.z]));
    },
    [offset],
  );
  useLayoutEffect(() => {
    const [x, y, z] = cameraDirection(angle);
    camera.position.set(x * 38, y * 38 + 0.65, z * 38);
    camera.lookAt(0, 0.65, 0);
    camera.updateMatrixWorld();
    invalidate();
  }, [angle, camera, invalidate]);
  useLayoutEffect(() => {
    const c = camera as THREE.OrthographicCamera & { manual?: boolean };
    c.manual = true;
    const frame = () => {
      if (size.width < 2 || size.height < 2) return;
      const hall = gl.domElement.closest(".hall-panel");
      const side = document
        .querySelector(".decision-panel")
        ?.getBoundingClientRect();
      const canvas = gl.domElement.getBoundingClientRect();
      const overlap =
        !hall || hall.classList.contains("maximized") || !side
          ? 0
          : Math.max(
              0,
              Math.min(canvas.right, side.right) -
                Math.max(canvas.left, side.left),
            );
      const inset = overlap > 8 ? overlap : 0;
      const leftW = Math.max(280, size.width - inset);
      const next = viewScale(leftW, size.height, zoom);
      if (!next) return;
      c.top = size.height / 2;
      c.bottom = -size.height / 2;
      c.zoom = next;
      const shift = inset / (2 * next);
      c.left = -size.width / 2 + shift;
      c.right = size.width / 2 + shift;
      c.updateProjectionMatrix();
      invalidate();
    };
    frame();
    const observer = new ResizeObserver(frame);
    const panel = document.querySelector(".decision-panel");
    if (panel) observer.observe(panel);
    const host = gl.domElement.parentElement;
    if (host) observer.observe(host);
    return () => observer.disconnect();
  }, [camera, size.width, size.height, zoom, gl, invalidate]);
  return (
    <OrbitControls
      makeDefault
      target={[0, 0.65, 0]}
      enablePan={false}
      enableZoom={false}
      enableDamping={false}
      rotateSpeed={0.64}
      minPolarAngle={0.39}
      maxPolarAngle={1.23}
      minAzimuthAngle={(-DOOR_YAW_LIMIT * Math.PI) / 180}
      maxAzimuthAngle={(DOOR_YAW_LIMIT * Math.PI) / 180}
      onChange={onChange}
    />
  );
}

function Callouts({
  items,
  onSelect,
}: {
  items: SceneCallout[];
  onSelect: (id: string) => void;
}) {
  const { camera, size, gl, invalidate } = useThree();
  const root = useRef<HTMLDivElement | null>(null);
  const mounts = useRef(new Map<string, Root>());
  const itemsRef = useRef(items);
  const selectRef = useRef(onSelect);
  const point = useMemo(() => new THREE.Vector3(), []);
  itemsRef.current = items;
  selectRef.current = onSelect;
  const place = () => {
    const el = root.current;
    if (!el) return;
    const marks = [];
    for (const item of itemsRef.current) {
      const node = el.querySelector<HTMLElement>(
        `[data-anchor="${CSS.escape(item.id)}"]`,
      );
      if (!node) continue;
      point.set(item.anchor[0], item.anchor[1], item.anchor[2]).project(camera);
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      node.style.transform = `translate3d(${x}px,${y}px,0)`;
      node.style.visibility = point.z < 1 ? "visible" : "hidden";
      const button = node.querySelector("button");
      const gap = item.compact ? 12 : 34;
      marks.push({
        id: item.id,
        x,
        y,
        width:
          button && button.offsetWidth > 0
            ? button.offsetWidth
            : item.compact
              ? 40
              : 152,
        height:
          button && button.offsetHeight > 0
            ? button.offsetHeight
            : item.compact
              ? 18
              : 36,
        stem: item.stem !== false,
        gap,
        node,
      });
    }
    const canvas = gl.domElement.getBoundingClientRect();
    const side = document
      .querySelector(".decision-panel")
      ?.getBoundingClientRect();
    const hall = gl.domElement.closest(".hall-panel");
    const overlap =
      !hall || hall.classList.contains("maximized") || !side
        ? 0
        : Math.max(
            0,
            Math.min(canvas.right, side.right) -
              Math.max(canvas.left, side.left),
          );
    const visible = Math.max(280, size.width - (overlap > 8 ? overlap : 0));
    const spots = separateCallouts(marks, {
      width: visible,
      height: size.height,
    });
    for (const mark of marks) {
      const spot = spots.get(mark.id) ?? { shift: 0, lift: 0 };
      mark.node.style.setProperty("--callout-shift", spot.shift + "px");
      mark.node.style.setProperty("--callout-lift", spot.lift + "px");
      const rise = (mark.gap ?? 34) + spot.lift;
      const length = Math.hypot(spot.shift, rise);
      const angle = (Math.atan2(-rise, spot.shift) * 180) / Math.PI;
      mark.node.style.setProperty("--callout-length", length.toFixed(1) + "px");
      mark.node.style.setProperty("--callout-angle", angle.toFixed(2) + "deg");
    }
  };
  const paint = () => {
    const el = root.current;
    if (!el) return;
    const list = itemsRef.current;
    const ids = new Set(list.map((item) => item.id));
    for (const [id, mount] of mounts.current) {
      if (ids.has(id)) continue;
      mount.unmount();
      mounts.current.delete(id);
      el.querySelector(`[data-anchor="${CSS.escape(id)}"]`)?.remove();
    }
    for (const item of list) {
      let node = el.querySelector<HTMLElement>(
        `[data-anchor="${CSS.escape(item.id)}"]`,
      );
      let mount = mounts.current.get(item.id);
      if (!node || !mount) {
        node = document.createElement("div");
        node.dataset.anchor = item.id;
        el.appendChild(node);
        mount = createRoot(node);
        mounts.current.set(item.id, mount);
      }
      node.className =
        "hall-callout" +
        (item.selected ? " selected" : "") +
        (item.stem === false ? " no-stem" : "") +
        (item.compact ? " compact" : "");
      node.dataset.tone = item.tone;
      const signature = [
        item.caption,
        item.detail,
        item.value ?? "",
        item.unit ?? "",
        item.tone,
        item.stem === false,
        item.compact === true,
        item.selected,
      ].join(":");
      if (node.dataset.signature !== signature) {
        node.dataset.signature = signature;
        mount.render(
          <AssetLabel
            model={item}
            stem={item.stem !== false}
            compact={item.compact === true}
            onSelect={(id) => selectRef.current(id)}
          />,
        );
      }
    }
    place();
  };
  useLayoutEffect(() => {
    const host = gl.domElement.closest(".hall-render-surface");
    const el = document.createElement("div");
    el.className = "hall-callouts";
    host?.appendChild(el);
    root.current = el;
    paint();
    invalidate();
    return () => {
      mounts.current.forEach((mount) => mount.unmount());
      mounts.current.clear();
      el.remove();
      root.current = null;
    };
  }, [gl]);
  useLayoutEffect(() => {
    paint();
  }, [camera, size.width, size.height, items]);
  useFrame(() => {
    place();
  });
  return null;
}

function studioEnvironment() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, "#6a6e72");
  sky.addColorStop(0.34, "#2c3034");
  sky.addColorStop(0.55, "#141618");
  sky.addColorStop(1, "#070809");
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 256);
  const key = g.createRadialGradient(140, 48, 0, 140, 48, 130);
  key.addColorStop(0, "rgba(250,250,248,.85)");
  key.addColorStop(1, "rgba(250,250,248,0)");
  g.fillStyle = key;
  g.fillRect(0, 0, 512, 256);
  const rim = g.createRadialGradient(400, 110, 0, 400, 110, 70);
  rim.addColorStop(0, "rgba(180,184,188,.22)");
  rim.addColorStop(1, "rgba(180,184,188,0)");
  g.fillStyle = rim;
  g.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function Studio() {
  const { scene, gl, invalidate } = useThree();
  useLayoutEffect(() => {
    const tex = studioEnvironment();
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.04;
    invalidate();
    return () => {
      env.dispose();
      scene.environment = null;
    };
  }, [scene, gl, invalidate]);
  return null;
}

const gridVert = `
varying vec3 vW;
void main(){
  vec4 world=modelMatrix*vec4(position,1.0);
  vW=world.xyz;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const gridFrag = `
varying vec3 vW;
uniform vec3 uColor;
uniform vec2 uCenter;
uniform float uInner;
uniform float uOuter;
float stroke(vec2 p,float freq,float px){
  vec2 q=p*freq;
  vec2 g=abs(fract(q-0.5)-0.5)/fwidth(q);
  return 1.0-smoothstep(px-0.45,px+0.55,min(g.x,g.y));
}
void main(){
  float line=stroke(vW.xz,1.0,0.95);
  float dist=distance(vW.xz,uCenter);
  float fade=1.0-smoothstep(uInner,uOuter,dist);
  float alpha=line*0.20*fade;
  if(alpha<0.012) discard;
  gl_FragColor=vec4(uColor,alpha);
}`;

function Grid() {
  const { camera, size } = useThree();
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uColor: { value: new THREE.Color("#8a969e") },
          uCenter: { value: new THREE.Vector2() },
          uInner: { value: 24 },
          uOuter: { value: 36 },
        },
        vertexShader: gridVert,
        fragmentShader: gridFrag,
      }),
    [],
  );
  const mesh = useMemo(() => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.renderOrder = -1;
    plane.frustumCulled = false;
    plane.raycast = () => {};
    plane.scale.setScalar(0);
    return plane;
  }, [mat]);
  const stamp = useRef("");
  const right = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(), []);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const origin = useMemo(() => new THREE.Vector3(), []);
  const fit = () => {
    const ortho = camera as THREE.OrthographicCamera;
    if (!ortho.isOrthographicCamera || !ortho.zoom) return;
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (Math.abs(forward.y) < 0.08) return;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const dx = (ortho.right - ortho.left) / (2 * ortho.zoom);
    const dy = (ortho.top - ortho.bottom) / (2 * ortho.zoom);
    const cx = (ortho.right + ortho.left) / 2;
    const cy = (ortho.top + ortho.bottom) / 2;
    const planeY = -0.02;
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const su of [-1, 1])
      for (const sv of [-1, 1]) {
        origin
          .copy(camera.position)
          .addScaledVector(right, cx + su * dx)
          .addScaledVector(up, cy + sv * dy);
        origin.addScaledVector(forward, (planeY - origin.y) / forward.y);
        if (!Number.isFinite(origin.x) || !Number.isFinite(origin.z)) return;
        minX = Math.min(minX, origin.x);
        maxX = Math.max(maxX, origin.x);
        minZ = Math.min(minZ, origin.z);
        maxZ = Math.max(maxZ, origin.z);
      }
    if (!(maxX > minX && maxZ > minZ)) return;
    const mx = (minX + maxX) / 2,
      mz = (minZ + maxZ) / 2;
    const rad = Math.hypot(maxX - minX, maxZ - minZ) / 2;
    mesh.position.set(mx, planeY, mz);
    mesh.scale.set(
      Math.min(maxX - minX, 480) * 1.4,
      Math.min(maxZ - minZ, 480) * 1.4,
      1,
    );
    const u = mat.uniforms;
    u.uCenter.value.set(mx, mz);
    u.uInner.value = rad * 0.94;
    u.uOuter.value = rad * 1.32;
  };
  useLayoutEffect(() => {
    fit();
  }, [camera, size.width, size.height]);
  useFrame(() => {
    const ortho = camera as THREE.OrthographicCamera;
    const next = `${camera.position.x.toFixed(2)} ${camera.position.y.toFixed(2)} ${camera.position.z.toFixed(2)} ${ortho.zoom.toFixed(3)} ${ortho.left.toFixed(1)} ${ortho.right.toFixed(1)} ${size.width} ${size.height}`;
    if (next === stamp.current) return;
    stamp.current = next;
    fit();
  });
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mat.dispose();
    },
    [mesh, mat],
  );
  return <primitive object={mesh} />;
}

function Flow() {
  const { invalidate } = useThree();
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const tick = (now: number) => {
      if (!document.hidden) {
        flowClock.time.value = now * 0.001;
        invalidate();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [invalidate]);
  return null;
}

function FaultMotion({
  model,
  pumpStopped,
}: {
  model: HallEquipment;
  pumpStopped: boolean;
}) {
  const { invalidate } = useThree();
  const faultRed = useMemo(() => new THREE.Color("#e5484d"), []);
  useFrame(() => {
    const now = performance.now();
    if (model.stepLids(now)) invalidate();
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced || !pumpStopped || !model.faultLamp || !model.faultHalo) {
      if (model.faultLamp) model.faultLamp.color.copy(faultRed);
      if (model.faultHalo) model.faultHalo.opacity = 0.2;
      return;
    }
    const phase = 0.5 + 0.5 * Math.sin(((now / 1000) * Math.PI * 2) / 2.4);
    model.faultLamp.color.copy(faultRed).multiplyScalar(0.32 + 0.68 * phase);
    model.faultHalo.opacity = 0.04 + 0.42 * phase;
  });
  return null;
}

function Equipment(props: HallViewProps) {
  const [monoReady, setMonoReady] = useState(() =>
    document.fonts.check('400 16px "IBM Plex Mono"'),
  );
  useEffect(() => {
    if (monoReady) return;
    let live = true;
    document.fonts.load('400 16px "IBM Plex Mono"').then(() => {
      if (live) setMonoReady(true);
    });
    return () => {
      live = false;
    };
  }, [monoReady]);
  const model = useMemo(
    () => buildEquipment(props),
    [
      props.pumpStopped,
      props.inferred,
      props.showLabels,
      props.showLoops,
      monoReady,
    ],
  );
  const frames = useMemo(
    () => buildFrames(props),
    [props.selection, props.protecting, props.inferred],
  );
  const { gl, invalidate } = useThree();
  useEffect(() => () => model.dispose(), [model]);
  useEffect(() => {
    invalidate();
    return () => frames.dispose();
  }, [frames, invalidate]);
  useEffect(() => {
    model.paintTemperatures(props.temperatures);
    invalidate();
  }, [model, props.temperatures, invalidate]);
  useEffect(() => {
    model.paintFocus(selectedLoop(props.selection));
    invalidate();
  }, [model, props.selection, invalidate]);
  function device(e: ThreeEvent<PointerEvent | MouseEvent>) {
    return e.instanceId !== undefined
      ? (e.object.userData.deviceIds?.[e.instanceId] as string | undefined)
      : undefined;
  }
  function onClick(e: ThreeEvent<MouseEvent>) {
    const id = device(e);
    if (id && e.delta < 5) {
      e.stopPropagation();
      props.onSelect(id);
    }
  }
  return (
    <>
      <Studio />
      <hemisphereLight args={["#b4babf", "#24282c", 0.93]} />
      <directionalLight
        position={[-14, 24, 10]}
        intensity={1.23}
        color="#f3f4f5"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={2.4}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
      />
      <directionalLight
        position={[8, 8, -12]}
        intensity={0.46}
        color="#a8aeb3"
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.05, 0]}
        receiveShadow
        raycast={() => undefined}
      >
        <planeGeometry args={[160, 160]} />
        <shadowMaterial opacity={0.68} />
      </mesh>
      <primitive
        object={model.group}
        onClick={onClick}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          gl.domElement.style.cursor = device(e) ? "pointer" : "grab";
          e.stopPropagation();
        }}
        onPointerOut={() => {
          gl.domElement.style.cursor = "grab";
        }}
      />
      <primitive object={frames.group} />
      <FaultMotion model={model} pumpStopped={props.pumpStopped} />
      {props.showLabels && (
        <Callouts onSelect={props.onSelect} items={sceneCallouts(props)} />
      )}
      <CameraRig
        angle={props.angle}
        zoom={props.zoom}
        onHeading={props.onHeading}
      />
      <Grid />
      <Flow />
    </>
  );
}

export default function HallScene(props: HallViewProps) {
  const [lost, setLost] = useState(false);
  if (lost) throw new Error("Browser WebGL context unavailable");
  return (
    <Canvas
      aria-label="Interactive three-dimensional hall topology"
      frameloop="demand"
      orthographic
      shadows
      dpr={[1, 1.75]}
      gl={{
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
        toneMapping: THREE.ACESFilmicToneMapping,
      }}
      camera={{
        position: [initialX * 38, initialY * 38 + 0.65, initialZ * 38],
        near: 0.1,
        far: 400,
      }}
      onCreated={({ gl }) => {
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.setClearColor("#1c2024", 1);
        gl.toneMappingExposure = 1.12;
        gl.domElement.style.cursor = "grab";
        gl.domElement.addEventListener(
          "webglcontextlost",
          () => setLost(true),
          { once: true },
        );
      }}
    >
      <Equipment {...props} />
    </Canvas>
  );
}
