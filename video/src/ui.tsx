import type { CSSProperties, ReactNode } from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadFont as loadDisplay } from "@remotion/google-fonts/MochiyPopOne";
import { loadFont as loadBody } from "@remotion/google-fonts/ZenMaruGothic";

export const display = loadDisplay().fontFamily;
export const body = loadBody("normal", { weights: ["500", "700", "900"] }).fontFamily;

/** The product's own colours, so the film looks like the app. */
export const C = { paper: "#fff6ec", ink: "#3b2a3a", muted: "#6b4a63", pink: "#ff9dbb", pinkSoft: "#ffd3e0", mint: "#bfebd9", lavender: "#d9ccff", butter: "#ffe8a3", sky: "#d6f0f7", heart: "#ff6f9c", white: "#ffffff" };

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** 0 to 1 with a soft spring, starting at `at` frames into the scene. */
export function usePop(at = 0, damping = 14) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - at, fps, config: { damping, mass: 0.7 } });
}

export function useFade(at = 0, length = 12) {
  return interpolate(useCurrentFrame(), [at, at + length], [0, 1], clamp);
}

/** A full-screen scene that fades in at its start and out at its end. */
export function Scene({ bg, length, children }: { bg: string; length: number; children: ReactNode }) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 10, length - 10, length], [0, 1, 1, 0], clamp);
  return <div style={{ position: "absolute", inset: 0, background: bg, opacity, overflow: "hidden", fontFamily: body, color: C.ink }}>{children}</div>;
}

export function Rise({ at = 0, children, style }: { at?: number; children: ReactNode; style?: CSSProperties }) {
  const p = usePop(at);
  return <div style={{ opacity: Math.min(1, p * 1.4), transform: `translateY(${(1 - p) * 40}px)`, ...style }}>{children}</div>;
}

export function Pill({ children, bg = C.butter, size = 30, rotate = 0 }: { children: ReactNode; bg?: string; size?: number; rotate?: number }) {
  return (
    <span style={{ display: "inline-block", background: bg, border: `3px solid ${C.ink}`, borderRadius: 999, padding: `${size * 0.28}px ${size * 0.8}px`, fontSize: size, fontWeight: 900, transform: `rotate(${rotate}deg)`, boxShadow: `0 5px 0 ${C.ink}` }}>
      {children}
    </span>
  );
}

export function Card({ children, bg = C.white, style }: { children: ReactNode; bg?: string; style?: CSSProperties }) {
  return <div style={{ background: bg, border: `4px solid ${C.ink}`, borderRadius: 36, boxShadow: `0 9px 0 ${C.ink}`, padding: "30px 36px", ...style }}>{children}</div>;
}

/**
 * A phone showing a real screen capture. Tall captures scroll slowly from `from` to `to` (0 is the top, 1 the
 * bottom) over the scene, so more of the real screen is seen without cutting it.
 */
export function Phone({ shot, height = 860, at = 0, from = 0, to = 0, length = 240, tilt = 0, ratio }: { shot: string; height?: number; at?: number; from?: number; to?: number; length?: number; tilt?: number; ratio: number }) {
  const frame = useCurrentFrame();
  const p = usePop(at, 16);
  const width = height * 0.47;
  const inner = width - 20;
  const imgHeight = inner * ratio;
  const window = height - 20;
  const travel = Math.max(0, imgHeight - window);
  const t = interpolate(frame, [at + 15, at + length], [from, to], clamp);
  return (
    <div style={{ width, height, borderRadius: 54, border: `5px solid ${C.ink}`, background: C.ink, padding: 10, boxShadow: `0 14px 0 ${C.ink}, 0 40px 60px rgba(59,42,58,0.22)`, transform: `translateY(${(1 - p) * 120}px) rotate(${tilt}deg) scale(${0.9 + p * 0.1})`, opacity: Math.min(1, p * 1.5), flexShrink: 0 }}>
      <div style={{ width: inner, height: window, borderRadius: 42, overflow: "hidden", background: C.paper }}>
        <Img src={staticFile(`shots/${shot}`)} style={{ width: inner, height: imgHeight, display: "block", transform: `translateY(${-travel * t}px)` }} />
      </div>
    </div>
  );
}

/** A browser window showing a real desktop capture. */
export function Browser({ shot, width = 1180, at = 0, url }: { shot: string; width?: number; at?: number; url: string }) {
  const p = usePop(at, 16);
  return (
    <div style={{ width, borderRadius: 26, border: `4px solid ${C.ink}`, background: C.white, boxShadow: `0 10px 0 ${C.ink}, 0 40px 60px rgba(59,42,58,0.2)`, overflow: "hidden", transform: `translateY(${(1 - p) * 90}px)`, opacity: Math.min(1, p * 1.5) }}>
      <div style={{ height: 52, background: C.butter, borderBottom: `4px solid ${C.ink}`, display: "flex", alignItems: "center", gap: 10, padding: "0 20px" }}>
        {[C.pink, C.mint, C.lavender].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: 99, background: c, border: `2.5px solid ${C.ink}` }} />)}
        <span style={{ marginLeft: 14, background: C.white, border: `2.5px solid ${C.ink}`, borderRadius: 99, padding: "3px 18px", fontSize: 19, fontWeight: 700, fontFamily: "ui-monospace, Menlo, monospace" }}>{url}</span>
      </div>
      <Img src={staticFile(`shots/${shot}`)} style={{ width: "100%", display: "block" }} />
    </div>
  );
}

export function Heading({ children, size = 84, at = 0, style }: { children: ReactNode; size?: number; at?: number; style?: CSSProperties }) {
  return <Rise at={at} style={{ fontFamily: display, fontSize: size, lineHeight: 1.12, ...style }}>{children}</Rise>;
}

export function Text({ children, size = 34, at = 0, style }: { children: ReactNode; size?: number; at?: number; style?: CSSProperties }) {
  return <Rise at={at} style={{ fontSize: size, fontWeight: 700, lineHeight: 1.45, ...style }}>{children}</Rise>;
}

/** Soft blobs drifting behind a scene. */
export function Blobs({ colors = [C.pinkSoft, C.mint, C.butter] }: { colors?: string[] }) {
  const frame = useCurrentFrame();
  const spots = [{ x: 1640, y: 120, r: 190 }, { x: 110, y: 880, r: 150 }, { x: 1780, y: 930, r: 90 }];
  return (
    <>
      {spots.map((s, i) => (
        <div key={i} style={{ position: "absolute", left: s.x - s.r, top: s.y - s.r + Math.sin((frame + i * 40) / 38) * 14, width: s.r * 2, height: s.r * 2, borderRadius: "50%", background: colors[i % colors.length], opacity: 0.85 }} />
      ))}
    </>
  );
}
