import type { ReactNode } from 'react';

/** Interface icons: 24×24 grid, one stroke weight, drawn in the current text color. */
const shapes = {
  // Tools
  select: <path d="M5 3l14 8-6 1.6L10.5 19z" />,
  wall: <><path d="M3 8h18v8H3z" /><path d="M3 12h18M9 8v4M15 8v4M6 12v4M12 12v4M18 12v4" /></>,
  door: <><path d="M3 20h4M17 20h4M7 20V8" /><path d="M7 8a12 12 0 0 1 10 12" /></>,
  window: <><path d="M2 9v6M22 9v6M2 9h20M2 15h20M2 12h20M12 9v6" /></>,
  room: <><path d="M4 4h16v16h-6M10 20H4V4" /><path d="M8 9h8M8 13h5" /></>,
  dimension: <><path d="M4 6v12M20 6v12M4 12h16" /><path d="M2.5 13.5l3-3M18.5 13.5l3-3" /></>,
  measure: <><path d="M3 16.5L16.5 3 21 7.5 7.5 21z" /><path d="M7 12.5l2 2M10 9.5l2.5 2.5M13 6.5l2 2" /></>,
  text: <path d="M5 7V5h14v2M12 5v14M9 19h6" />,
  stamp: <><path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" /><path d="M3 12.5a1.5 1.5 0 0 1 3 0V14h12v-1.5a1.5 1.5 0 0 1 3 0V18H3zM5 18v2M19 18v2" /></>,
  eraser: <><path d="M8.5 19.5L3.7 14.7a1.5 1.5 0 0 1 0-2.1L12.6 3.7a1.5 1.5 0 0 1 2.1 0l5.6 5.6a1.5 1.5 0 0 1 0 2.1l-8.1 8.1z" /><path d="M8 8.3l7.7 7.7M8.5 19.5H20" /></>,
  archline: <><path d="M3 19L21 5" strokeDasharray="5 2.5 1 2.5" /></>,
  stair: <path d="M3 20v-4h4.5v-4H12V8h4.5V4H21M3 20h18V4" />,
  shape: <><path d="M3 12.5h8.5V21H3z" /><circle cx="16.5" cy="7.5" r="4.5" /></>,

  // Editing
  undo: <path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3" />,
  redo: <path d="M16 5l4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h3" />,
  cut: <><circle cx="6" cy="18" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="M7.5 16L17 4M16.5 16L7 4" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="1.5" /><path d="M5.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5" /></>,
  paste: <><path d="M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2" /><rect x="8" y="3" width="8" height="4" rx="1" /></>,
  duplicate: <><rect x="9" y="9" width="11" height="11" rx="1.5" /><path d="M14.5 12v5M12 14.5h5M5.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5" /></>,
  trash: <path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14M10 10.5v6M14 10.5v6" />,
  selectAll: <><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /><path d="M8.5 8.5h7v7h-7z" /></>,
  rotate: <path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4L20 9.3M20 4.5v4.8h-4.8" />,
  mirrorX: <path d="M12 3v18M9 7l-6 10h6zM15 7l6 10h-6z" />,
  mirrorY: <path d="M3 12h18M7 9l10-6v6zM7 15l10 6v-6z" />,
  alignLeft: <path d="M4 3v18M8 6h12v4H8zM8 14h7v4H8z" />,
  alignCenter: <path d="M12 3v3M12 10v4M12 18v3M5 6h14v4H5zM8 14h8v4H8z" />,
  alignRight: <path d="M20 3v18M4 6h12v4H4zM9 14h7v4H9z" />,
  alignTop: <path d="M3 4h18M6 8h4v12H6zM14 8h4v7h-4z" />,
  alignMiddle: <path d="M3 12h3M10 12h4M18 12h3M6 5h4v14H6zM14 8h4v8h-4z" />,
  alignBottom: <path d="M3 20h18M6 4h4v12H6zM14 9h4v7h-4z" />,
  distributeX: <path d="M3 3v18M21 3v18M9.5 7h5v10h-5z" />,
  distributeY: <path d="M3 3h18M3 21h18M7 9.5h10v5H7z" />,
  toFront: <><path d="M9 4h11v11H9z" fill="currentColor" fillOpacity=".25" /><path d="M6 9H4v11h11v-2" /></>,
  toBack: <><path d="M15 9V4H4v11h5" fill="currentColor" fillOpacity=".25" /><path d="M9 9h11v11H9z" /></>,
  lock: <><rect x="5" y="11" width="14" height="9.5" rx="1.5" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></>,
  unlock: <><rect x="5" y="11" width="14" height="9.5" rx="1.5" /><path d="M8 11V7.5a4 4 0 0 1 7.7-1.5" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  eyeOff: <path d="M4 4l16 16M9.5 5.9A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.7 3.4M6.2 7.6A15.5 15.5 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1.1M10 10.1a2.8 2.8 0 0 0 3.9 3.9" />,

  // View
  grid: <path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" />,
  snap: <path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4zM6 8h4M14 8h4" />,
  ortho: <path d="M5 4v15h15M5 14h5v5" />,
  ruler: <path d="M2.5 8h19v8h-19zM6.5 8v3M10 8v4.5M13.5 8v3M17 8v4.5" />,
  fit: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  zoomSelection: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5M8.5 11h5M11 8.5v5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  plan: <path d="M4 4h16v16H4zM4 12h6M14 12h6M12 4v5M12 15v5" />,
  cube: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  walk: <><circle cx="13" cy="4.5" r="1.8" /><path d="M9 21l2.5-6.5L9.5 12l1-4.5 3 .5 1.5 3 3 1M14 21l-1-4.5-2.5-2.5M10.5 7.5L7 9.5V13" /></>,
  compass: <><circle cx="12" cy="12" r="8.5" /><path d="M12 6.5l2.5 9L12 13.8l-2.5 1.7z" /></>,
  layers: <path d="M12 4l9 4.5-9 4.5-9-4.5zM3 12.5l9 4.5 9-4.5M3 16.5L12 21l9-4.5" />,
  sliders: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4" />,
  library: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  keyboard: <path d="M2.5 6.5h19v11h-19zM6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M7.5 14h9" />,

  // Files and general
  file: <path d="M6 3h8l4.5 4.5V21H6zM14 3v4.5h4.5" />,
  folder: <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.7l2 2.5h8.3A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z" />,
  save: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H16l4 4v10.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM8 4v5h7V4M7.5 20v-6.5h9V20" />,
  export: <path d="M12 15V4M8 7.5L12 3.5l4 4M5 12.5V20h14v-7.5" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth="2.6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevronDown: <path d="M6.5 9.5L12 15l5.5-5.5" />,
  chevronRight: <path d="M9.5 6.5L15 12l-5.5 5.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.5 9.7a2.6 2.6 0 1 1 3.7 2.3c-.8.4-1.2.9-1.2 1.8M12 16.8h.01" /></>,
  heart: <path d="M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z" />,
  message: <path d="M4 5h16v11h-8.5L7 20v-4H4z" />,
  warning: <path d="M12 4l9 16H3zM12 10v4.5M12 17.3h.01" />,
  pencil: <path d="M4 20l1-4.5L16 4.5l3.5 3.5-11 11zM13.5 7l3.5 3.5" />,
  table: <path d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 10v9" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof shapes;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      {shapes[name]}
    </svg>
  );
}
