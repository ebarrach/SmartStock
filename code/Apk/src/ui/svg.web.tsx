import React from 'react';
import type {
  SvgProps,
  RectProps,
  LinearGradientProps,
  StopProps,
} from 'react-native-svg';
// The shared chart uses this small SVG subset. Web renders standard SVG rather
// than loading native Fabric modules; geometry and interaction remain shared.
/**
 * Restricts an SVG property to a value accepted by the DOM.
 * @param v - Candidate native SVG property value.
 * @returns A number, string or undefined.
 */
const scalar = (v: unknown) =>
  typeof v === 'number' || typeof v === 'string' ? v : undefined;
/**
 * Maps the shared SVG container properties to a browser SVG element.
 * @param props - Dimensions, viewport, accessibility and children of the SVG container.
 * @returns Browser SVG container.
 */
export default function Svg({
  children,
  width,
  height,
  viewBox,
  style,
  accessible,
  pointerEvents,
}: SvgProps) {
  return (
    <svg
      width={scalar(width)}
      height={scalar(height)}
      viewBox={viewBox}
      style={style as React.CSSProperties}
      aria-hidden={accessible === false}
      pointerEvents={pointerEvents}
    >
      {children}
    </svg>
  );
}
/**
 * Maps a shared rectangle's geometry and color to a browser SVG rectangle.
 * @param props - Rectangle dimensions, coordinates and paint attributes.
 * @returns Browser SVG rectangle.
 */
export function Rect({ x, y, width, height, rx, fill, stroke }: RectProps) {
  return (
    <rect
      x={scalar(x)}
      y={scalar(y)}
      width={scalar(width)}
      height={scalar(height)}
      rx={scalar(rx)}
      fill={scalar(fill) as string}
      stroke={scalar(stroke) as string}
    />
  );
}
/**
 * Wraps shared SVG definitions in a browser definitions element.
 * @param props.children - Definitions such as gradient elements.
 * @returns Browser SVG definitions element.
 */
export function Defs({ children }: React.PropsWithChildren) {
  return <defs>{children}</defs>;
}
/**
 * Renders a shared gradient with browser-compatible coordinates.
 * @param props - Gradient identity, endpoints and color stops.
 * @returns Browser linear gradient definition.
 */
export function LinearGradient({
  children,
  id,
  x1,
  y1,
  x2,
  y2,
}: LinearGradientProps) {
  return (
    <linearGradient
      id={id}
      x1={scalar(x1)}
      y1={scalar(y1)}
      x2={scalar(x2)}
      y2={scalar(y2)}
    >
      {children}
    </linearGradient>
  );
}
/**
 * Renders a shared gradient color stop in the browser.
 * @param props - Position and color of the stop.
 * @returns Browser SVG stop element.
 */
export function Stop({ offset, stopColor }: StopProps) {
  return (
    <stop offset={scalar(offset)} stopColor={scalar(stopColor) as string} />
  );
}
