import type { ReactNode } from "react";

/** The app's own icons: strokes on a 24 px grid, each weighted to sit level with 17 px text. */
type IconProps = { size?: number; className?: string };

const Svg = ({ children, size = 24, width = 1.9, className }: IconProps & { children: ReactNode; width?: number }) => (
  <svg className={className ? `icon ${className}` : "icon"} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const BackIcon = (p: IconProps) => <Svg width={2.3} {...p}><path d="M14.5 4.5L7 12l7.5 7.5" /></Svg>;
export const ChevronIcon = (p: IconProps) => <Svg size={16} width={2.4} {...p}><path d="M9 5l7 7-7 7" /></Svg>;
export const CheckIcon = (p: IconProps) => <Svg size={18} width={2.4} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
export const PlusIcon = (p: IconProps) => <Svg width={2.2} {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const CloseIcon = (p: IconProps) => <Svg width={2.4} {...p}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></Svg>;
/** Leaves the app: a link that opens in the browser. */
export const OutsideIcon = (p: IconProps) => <Svg size={16} width={2.4} {...p}><path d="M8 16L16.5 7.5M9.5 7.5h7v7" /></Svg>;
export const ArrowIcon = (p: IconProps) => <Svg width={2.2} {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
export const MinusIcon = (p: IconProps) => <Svg width={2.2} {...p}><path d="M6 12h12" /></Svg>;
export const PeopleIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5" />
    <path d="M16 4.8a3.5 3.5 0 010 6.4M18.5 14.9c1.7.8 2.7 2.5 3 5.1" />
  </Svg>
);
/** A cog with teeth. (A circle with rays reads as brightness, or a theme switch.) */
export const GearIcon = (p: IconProps) => (
  <Svg width={1.7} {...p}>
    <path d="M10.34 4.79L10.58 2.51A9.6 9.6 0 0 1 13.42 2.51L13.66 4.79A7.4 7.4 0 0 1 15.92 5.72L15.92 5.72L17.71 4.28A9.6 9.6 0 0 1 19.72 6.29L18.28 8.08A7.4 7.4 0 0 1 19.21 10.34L19.21 10.34L21.49 10.58A9.6 9.6 0 0 1 21.49 13.42L19.21 13.66A7.4 7.4 0 0 1 18.28 15.92L18.28 15.92L19.72 17.71A9.6 9.6 0 0 1 17.71 19.72L15.92 18.28A7.4 7.4 0 0 1 13.66 19.21L13.66 19.21L13.42 21.49A9.6 9.6 0 0 1 10.58 21.49L10.34 19.21A7.4 7.4 0 0 1 8.08 18.28L8.08 18.28L6.29 19.72A9.6 9.6 0 0 1 4.28 17.71L5.72 15.92A7.4 7.4 0 0 1 4.79 13.66L4.79 13.66L2.51 13.42A9.6 9.6 0 0 1 2.51 10.58L4.79 10.34A7.4 7.4 0 0 1 5.72 8.08L5.72 8.08L4.28 6.29A9.6 9.6 0 0 1 6.29 4.28L8.08 5.72A7.4 7.4 0 0 1 10.34 4.79Z" />
    <circle cx="12" cy="12" r="3.1" />
  </Svg>
);
export const ShareIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 15V3.5M8 7l4-4 4 4" />
    <path d="M7.5 10.5H6a1.5 1.5 0 00-1.5 1.5v7.5A1.5 1.5 0 006 21h12a1.5 1.5 0 001.5-1.5V12a1.5 1.5 0 00-1.5-1.5h-1.5" />
  </Svg>
);
export const BackspaceIcon = (p: IconProps) => (
  <Svg width={2} {...p}>
    <path d="M9.2 5.5h9.3A1.5 1.5 0 0 1 20 7v10a1.5 1.5 0 0 1-1.5 1.5H9.2a1.5 1.5 0 0 1-1.1-.5L3 12l5.1-6a1.5 1.5 0 0 1 1.1-.5z" />
    <path d="M11.5 9.5l5 5M16.5 9.5l-5 5" />
  </Svg>
);
/** A check that can draw itself: its length is 1, so a dash offset from 1 to 0 writes it. */
export const DrawnCheck = ({ size = 24 }: IconProps) => (
  <svg className="icon drawn-check" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path pathLength={1} d="M4.5 12.5l5 5L19.5 7" />
  </svg>
);
export const ClockIcon = (p: IconProps) => <Svg size={14} width={2.2} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
