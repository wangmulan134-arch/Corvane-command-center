import { useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { artwork, nameplate } from "./artwork";
import { sceneCallouts, separateCallouts } from "./AssetLabel";
import {
  cameraDirection,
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
  RACK_TOP_IDLE,
  RACK_W,
  racks,
  selectedLoop,
  temperatureColor,
  WARNING_TEMPERATURE,
  viewScale,
  type HallViewProps,
  type Point,
} from "./layout";

const urls = new Map<string, string>();
function texture(face: Parameters<typeof artwork>[0], accent?: string) {
  const key = face + (accent ?? "");
  if (!urls.has(key)) urls.set(key, artwork(face, accent).toDataURL());
  return urls.get(key)!;
}
function plateTexture(id: string) {
  const key = "plate:" + id;
  const ready = document.fonts.check('400 16px "IBM Plex Mono"');
  if (ready && urls.has(key)) return urls.get(key)!;
  const url = nameplate(id).toDataURL();
  if (ready) urls.set(key, url);
  return url;
}

export function HallPlan(props: HallViewProps) {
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
  const prefix = useId().replace(/[^\w-]/g, "");
  const [dx, dy, dz] = cameraDirection(props.angle);
  const horizontal = Math.hypot(dx, dz),
    sx = dx / horizontal,
    cz = dz / horizontal;
  const W = 700,
    H = 421,
    S = viewScale(W, H, props.zoom);
  const project = ([x, y, z]: Point) => [
    W / 2 + (cz * x - sx * z) * S,
    H / 2 + (dy * (sx * x + cz * z) - (y - 0.65) * horizontal) * S,
  ];
  const pickedLoop = selectedLoop(props.selection);
  const loopOpacity = (loop: number) =>
    pickedLoop != null && pickedLoop !== loop ? LOOP_REST_GAIN : 1;
  const pts = (a: Point[]) => a.map((p) => project(p).join(",")).join(" ");
  const poly = (a: Point[], fill: string, stroke?: string) => (
    <polygon points={pts(a)} fill={fill} stroke={stroke} strokeWidth={0.52} />
  );
  function outline(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
  ): Point[] {
    return [
      [x - w / 2, y, z - d / 2],
      [x + w / 2, y, z - d / 2],
      [x + w / 2, y, z + d / 2],
      [x - w / 2, y, z + d / 2],
    ];
  }
  function block(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    palette: string[],
  ) {
    const top = outline(x, y + h, z, w, d),
      base = outline(x, y, z, w, d);
    const a = dx > 0 ? 1 : 3,
      b = dz > 0 ? 2 : 0;
    return (
      <>
        {[a, b].map((i, k) => (
          <polygon
            key={i}
            points={pts([top[i], top[(i + 1) % 4], base[(i + 1) % 4], base[i]])}
            fill={palette[k + 1]}
            stroke="#2a3036"
            strokeWidth={0.44}
          />
        ))}
        {poly(top, palette[0], "#32383e")}
      </>
    );
  }
  const roofColors = Array.from(
    new Set([
      RACK_TOP_IDLE,
      ...Object.values(props.temperatures)
        .filter((value) => value >= WARNING_TEMPERATURE)
        .map(temperatureColor),
    ]),
  );
  const defs = useMemo(
    () => (
      <defs>
        {roofColors.map((color) => (
          <image
            key={color}
            id={prefix + "roof" + color.slice(1)}
            href={texture("roof", color)}
            width="1"
            height="1"
            preserveAspectRatio="none"
          />
        ))}
        <image
          id={prefix + "front"}
          href={texture("front")}
          width="1"
          height="1"
          preserveAspectRatio="none"
        />
        <image
          id={prefix + "side"}
          href={texture("side")}
          width="1"
          height="1"
          preserveAspectRatio="none"
        />
        <image
          id={prefix + "rear"}
          href={texture("rear")}
          width="1"
          height="1"
          preserveAspectRatio="none"
        />
        {racks.map((rack) => (
          <image
            key={rack.id}
            id={prefix + "plate" + rack.id}
            href={plateTexture(rack.id)}
            width="1"
            height="1"
            preserveAspectRatio="none"
          />
        ))}
      </defs>
    ),
    [roofColors.join(","), prefix, monoReady],
  );
  function panel(name: string, start: Point, right: Point, bottom: Point) {
    const [x, y] = project(start),
      [rx, ry] = project(right),
      [bx, by] = project(bottom);
    return (
      <use
        href={"#" + prefix + name}
        transform={
          "matrix(" + [rx - x, ry - y, bx - x, by - y, x, y].join(" ") + ")"
        }
      />
    );
  }
  function cylinderOutline(
    x: number,
    y: number,
    z: number,
    r: number,
    len: number,
  ) {
    const n = 28,
      reach = len / 2 + 0.04,
      rr = r + 0.06;
    const ring = (ox: number) => {
      const loop: Point[] = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        loop.push([x + ox, y + Math.cos(a) * rr, z + Math.sin(a) * rr]);
      }
      return (
        <polyline
          points={pts(loop)}
          fill="none"
          stroke="#f4f6f7"
          strokeWidth="1.35"
        />
      );
    };
    return (
      <>
        {ring(-reach)}
        {ring(reach)}
        {[0, 1, 2, 3].map((k) => {
          const a = (k * Math.PI) / 2,
            c = Math.cos(a) * rr,
            s = Math.sin(a) * rr;
          return (
            <polyline
              key={k}
              points={pts([
                [x - reach, y + c, z + s],
                [x + reach, y + c, z + s],
              ])}
              fill="none"
              stroke="#f4f6f7"
              strokeWidth="1.35"
            />
          );
        })}
      </>
    );
  }
  function pipe(a: Point, b: Point, r: number, color: string) {
    const [x, y] = project(a),
      [xx, yy] = project(b);
    return (
      <>
        <line
          x1={x}
          y1={y}
          x2={xx}
          y2={yy}
          stroke="#12161a"
          strokeWidth={2 * r * S + 1}
          strokeLinecap="round"
        />
        <line
          x1={x}
          y1={y}
          x2={xx}
          y2={yy}
          stroke={color}
          strokeWidth={2 * r * S}
          strokeLinecap="round"
        />
        <line
          x1={x}
          y1={y - r * S * 0.35}
          x2={xx}
          y2={yy - r * S * 0.35}
          stroke="#f4f6f7"
          strokeOpacity=".18"
          strokeWidth={r * S * 0.35}
          strokeLinecap="round"
        />
      </>
    );
  }
  const chunks: { depth: number; key: string; node: ReactNode }[] = [];
  function clickable(id: string, content: ReactNode) {
    return (
      <g
        role="button"
        tabIndex={0}
        aria-label={"Select " + id}
        style={{ cursor: "pointer" }}
        onClick={() => props.onSelect(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            props.onSelect(id);
          }
        }}
      >
        <title>{id}</title>
        {content}
      </g>
    );
  }
  for (const { id, x, z } of racks) {
    const reading = props.temperatures[id];
    const topColor =
      reading !== undefined && reading >= WARNING_TEMPERATURE
        ? temperatureColor(reading)
        : RACK_TOP_IDLE;
    const top = RACK_H + 0.135;
    const x0 = x - RACK_W / 2,
      x1 = x + RACK_W / 2,
      z0 = z - RACK_D / 2,
      z1 = z + RACK_D / 2;
    const fx = dx > 0 ? x1 : x0,
      fz = dz > 0 ? z1 : z0;
    const f = dz > 0 ? [x0, x1] : [x1, x0],
      s = dx > 0 ? [z1, z0] : [z0, z1];
    const selected = props.selection === id;
    chunks.push({
      depth: x * dx + z * dz,
      key: id,
      node: clickable(
        id,
        <>
          {block(x, 0.04, z, RACK_W, 0.12, RACK_D, [
            "#2a2e32",
            "#23272b",
            "#1c2024",
          ])}
          {panel("side", [fx, top, s[0]], [fx, top, s[1]], [fx, 0.15, s[0]])}
          {panel(
            dz > 0 ? "front" : "rear",
            [f[0], top, fz],
            [f[1], top, fz],
            [f[0], 0.15, fz],
          )}
          {panel(
            "roof" + topColor.slice(1),
            [x0, top, z0],
            [x1, top, z0],
            [x0, top, z1],
          )}
          <polygon
            points={pts(outline(x, top, z, RACK_W, RACK_D))}
            stroke={topColor}
            strokeWidth="1"
            fill="none"
          />
          {selected &&
            (() => {
              const base = 0.08,
                height = top - base,
                bw = RACK_W + 0.04,
                bd = RACK_D + 0.04;
              const roof = outline(x, base + height, z, bw, bd),
                foot = outline(x, base, z, bw, bd);
              const segs: [Point, Point][] = [];
              for (let i = 0; i < 4; i++)
                segs.push(
                  [roof[i], roof[(i + 1) % 4]],
                  [foot[i], foot[(i + 1) % 4]],
                  [foot[i], roof[i]],
                );
              return segs.map((seg, i) => (
                <polyline
                  key={i}
                  points={pts(seg)}
                  fill="none"
                  stroke="#f4f6f7"
                  strokeWidth="1.45"
                />
              ));
            })()}
          <polyline
            points={pts([
              [x0 + 0.05, top - 0.06, fz],
              [x1 - 0.05, top - 0.06, fz],
            ])}
            stroke="#12161a"
            strokeWidth="1.4"
          />
          {dz > 0 &&
            panel(
              "plate" + id,
              [x - RACK_PLATE_W / 2, RACK_PLATE_TOP, z1],
              [x + RACK_PLATE_W / 2, RACK_PLATE_TOP, z1],
              [x - RACK_PLATE_W / 2, RACK_PLATE_TOP - RACK_PLATE_H, z1],
            )}
        </>,
      ),
    });
  }
  for (let row = 0; row < 4; row++) {
    const id = "P" + (row + 1),
      x = PUMP_X,
      z = loopZ(row) - 0.12,
      stopped = row === 2 && props.pumpStopped;
    const col = stopped ? "#e5484d" : "#0c5484";
    const supply = stopped ? "#e5484d" : "#0cb9ff";
    chunks.push({
      depth: x * dx + z * dz,
      key: id,
      node: clickable(
        id,
        <>
          {block(x, 0.03, z, 1.46, 0.15, 1.0, [
            "#22262c",
            "#14181c",
            "#1c242c",
          ])}
          {block(x, 0.18, z, 0.89, 0.25, 0.5, [
            "#2a3036",
            "#181c20",
            "#22262c",
          ])}
          {pipe([x - 0.61, 0.53, z], [x + 0.11, 0.53, z], 0.24, col)}
          {Array.from({ length: 7 }, (_, k) => {
            const center = project([x - 0.5 + k * 0.074, 0.53, z]);
            return (
              <ellipse
                key={k}
                cx={center[0]}
                cy={center[1]}
                rx={S * 0.16}
                ry={S * 0.24}
                fill="none"
                stroke={stopped ? "#e5484d" : "#0c5484"}
                strokeWidth="1.4"
                transform={"rotate(-20 " + center.join(" ") + ")"}
              />
            );
          })}
          {pipe([x + 0.02, 0.54, z], [x + 0.48, 0.54, z], 0.32, col)}
          {pipe([x + 0.47, 0.54, z], [x + 0.58, 0.54, z], 0.22, supply)}
          {stopped ? (
            <g className="hall-fault-lamp">
              {block(x - 0.28, 0.76, z, 0.27, 0.15, 0.24, [
                "#e5484d",
                "#1c242c",
                "#22262c",
              ])}
            </g>
          ) : (
            block(x - 0.28, 0.76, z, 0.27, 0.15, 0.24, [
              "#0ccc6c",
              "#1c242c",
              "#22262c",
            ])
          )}
          {props.selection === id &&
            cylinderOutline(x - 0.06, 0.43, z, 0.26, 1.1)}
        </>,
      ),
    });
  }
  return (
    <svg
      className="hall-vector"
      viewBox={`0 0 ${W} ${H}`}
      aria-label="Interactive isometric hall topology"
    >
      {defs}
      {Array.from({ length: 35 }, (_, i) => (
        <g key={i} stroke="#2a3036" strokeOpacity=".7" strokeWidth=".55">
          <polyline
            points={pts([
              [i - 17, -0.81, -18],
              [i - 17, -0.81, 18],
            ])}
          />
          <polyline
            points={pts([
              [-18, -0.81, i - 17],
              [18, -0.81, i - 17],
            ])}
          />
        </g>
      ))}
      {[0, 1, 2, 3].map((i) => {
        const z = loopZ(i),
          color = i === 2 && props.inferred ? "#fff200" : "#8e949c",
          stopped = i === 2 && props.pumpStopped,
          supply = stopped ? "#4a555c" : "#35b7ff",
          ret = stopped ? "#5a453e" : "#ff6a3c";
        return (
          <g key={i} opacity={loopOpacity(i + 1)}>
            {props.showLoops && (
              <>
                {pipe(
                  [PUMP_X + 0.76, 0.342, z - 1.19],
                  [6.18, 0.342, z - 1.19],
                  0.087,
                  ret,
                )}
                {pipe(
                  [PUMP_X + 0.3, 0.15, z - 0.93],
                  [6.18, 0.15, z - 0.93],
                  0.09,
                  supply,
                )}
                {pipe(
                  [PUMP_X + 0.3, 0.15, z - 0.93],
                  [PUMP_X + 0.3, 0.5, z - 0.12],
                  0.09,
                  supply,
                )}
                {racks.slice(i * 10, i * 10 + 10).map(({ id, x }) => (
                  <g key={id}>
                    {pipe(
                      [x, 0.15, z - 0.93],
                      [x, 0.15, z - 0.64],
                      0.06,
                      supply,
                    )}
                  </g>
                ))}
              </>
            )}
            {i === 2 && props.inferred && !props.protecting && (
              <polygon
                points={pts(outline(0.63, 0.22, z, 12.05, 2.03))}
                fill="none"
                stroke="#fff200"
                strokeWidth="1.45"
                strokeDasharray="5 3.5"
              />
            )}
            {props.showLabels &&
              [6.6, -7.29].map((x) => {
                const lp = project([x, 0.04, z]);
                return (
                  <text
                    key={x}
                    x={lp[0]}
                    y={lp[1]}
                    textAnchor="middle"
                    fontFamily="monospace"
                    fontSize="8"
                    fill={color}
                  >
                    L0{i + 1}
                  </text>
                );
              })}
          </g>
        );
      })}
      {chunks
        .sort((a, b) => a.depth - b.depth)
        .map((c) => {
          const rack = /^R(\d+)/.exec(c.key);
          const pump = /^P([1-4])$/.exec(c.key);
          const loop = rack
            ? Math.ceil(Number(rack[1]) / 10)
            : pump
              ? Number(pump[1])
              : null;
          return (
            <g key={c.key} opacity={loop == null ? 1 : loopOpacity(loop)}>
              {c.node}
            </g>
          );
        })}
      {props.inferred && !props.protecting && (
        <g opacity={loopOpacity(3)}>
          <polygon
            points={pts(outline(0.63, RACK_H + 0.215, loopZ(2), 11.95, 1.76))}
            fill="none"
            stroke="#fff200"
            strokeWidth="1.3"
            strokeDasharray="5 3.5"
            pointerEvents="none"
          />
        </g>
      )}
      {props.inferred &&
        props.protecting &&
        (() => {
          const { x, w, d, y0, y1 } = loop3Cover;
          const z = loopZ(2);
          const top = outline(x, y1, z, w, d),
            base = outline(x, y0, z, w, d);
          const sideA = dx > 0 ? 1 : 3,
            sideB = dz > 0 ? 2 : 0;
          const edges: [Point, Point][] = [];
          for (let i = 0; i < 4; i++)
            edges.push(
              [top[i], top[(i + 1) % 4]],
              [base[i], base[(i + 1) % 4]],
              [base[i], top[i]],
            );
          return (
            <g pointerEvents="none" opacity={loopOpacity(3)}>
              {[sideA, sideB].map((i) => (
                <polygon
                  key={i}
                  points={pts([
                    top[i],
                    top[(i + 1) % 4],
                    base[(i + 1) % 4],
                    base[i],
                  ])}
                  fill={PROTECT_COLOR}
                  fillOpacity={0.22}
                  stroke="none"
                />
              ))}
              <polygon
                points={pts(top)}
                fill={PROTECT_COLOR}
                fillOpacity={0.1}
                stroke="none"
              />
              {edges.map((seg, i) => (
                <polyline
                  key={i}
                  points={pts(seg)}
                  fill="none"
                  stroke={PROTECT_COLOR}
                  strokeWidth="1.45"
                />
              ))}
            </g>
          );
        })()}
      {props.protecting &&
        (() => {
          const rack = racks.find((item) => item.id === props.selection);
          if (!rack) return null;
          const lid = RACK_H + 0.135,
            base = 0.08,
            bw = RACK_W + 0.04,
            bd = RACK_D + 0.04;
          const roof = outline(rack.x, lid, rack.z, bw, bd),
            foot = outline(rack.x, base, rack.z, bw, bd);
          const segs: [Point, Point][] = [];
          for (let i = 0; i < 4; i++)
            segs.push(
              [roof[i], roof[(i + 1) % 4]],
              [foot[i], foot[(i + 1) % 4]],
              [foot[i], roof[i]],
            );
          return (
            <g pointerEvents="none">
              {segs.map((seg, i) => (
                <polyline
                  key={i}
                  points={pts(seg)}
                  fill="none"
                  stroke="#f4f6f7"
                  strokeWidth="1.45"
                />
              ))}
            </g>
          );
        })()}
      {props.showLabels &&
        (() => {
          const items = sceneCallouts(props);
          const marks = items.map((item) => {
            const [x, y] = project(item.anchor);
            const text = item.compact
              ? (item.value ?? "") + "°"
              : item.value
                ? item.caption + "  " + item.detail + "  " + item.value + "°"
                : item.caption + " · " + item.detail;
            const gap = item.compact ? 12 : 34;
            const width = item.compact
              ? text.length * 6.4 + 22
              : Math.max(72, text.length * 6.2 + 18);
            return {
              id: item.id,
              x,
              y,
              width,
              height: item.compact ? 16 : 20,
              stem: item.stem !== false,
              gap,
              item,
              text,
            };
          });
          const spots = separateCallouts(marks, { width: W, height: H });
          return marks.map((mark) => {
            const spot = spots.get(mark.id) ?? { shift: 0, lift: 0 };
            const tone =
              mark.item.tone === "critical"
                ? "#e5484d"
                : mark.item.tone === "protected"
                  ? "#0ccc6c"
                  : mark.item.tone === "nominal"
                    ? "#0cb9ff"
                    : "#fff200";
            const px = mark.x + spot.shift;
            const py = mark.stem
              ? mark.y - (mark.gap ?? 34) - spot.lift - 10
              : mark.y - spot.lift;
            const picked = props.selection === mark.id;
            return (
              <g key={mark.id}>
                {clickable(
                  mark.id,
                  <>
                    {mark.stem && (
                      <line
                        x1={mark.x}
                        y1={mark.y}
                        x2={px}
                        y2={py + 10}
                        stroke={picked ? "#f4f6f7" : tone}
                      />
                    )}
                    {picked && (
                      <rect
                        x={px - mark.width / 2 - 3}
                        y={py - 13}
                        width={mark.width + 6}
                        height="26"
                        rx="4"
                        fill="none"
                        stroke="#f4f6f7"
                        strokeWidth="1.5"
                      />
                    )}
                    <rect
                      x={px - mark.width / 2}
                      y={py - 10}
                      width={mark.width}
                      height="20"
                      rx="2"
                      fill="#1a1e22"
                      stroke={tone}
                    />
                    {mark.id === "P3" && (
                      <circle
                        className="hall-fault-light"
                        cx={px - mark.width / 2 + 10}
                        cy={py}
                        r="2.75"
                        fill={tone}
                      />
                    )}
                    <text
                      textAnchor="middle"
                      x={mark.id === "P3" ? px + 6 : px}
                      y={py + 3.8}
                      fontFamily="monospace"
                      fontSize="11"
                      fontWeight="bold"
                      fill={tone}
                    >
                      {mark.text}
                    </text>
                  </>,
                )}
              </g>
            );
          });
        })()}
    </svg>
  );
}
