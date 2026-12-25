const PATHS = {
  label: "M3 12V4h8l9 9-8 8-9-9z M7.5 7.5h.01",
  camera: "M4 8h4l2-3h4l2 3h4v11H4z M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  print: "M4 7h16v10H4z M8 7V3h8v4 M8 17v4h8v-4",
  thread: "M4 20L18 6 M16 4l4 4 M6 14c3 0 4 4 7 4",
  drop: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z",
  box: "M3 8l9-5 9 5v8l-9 5-9-5z M3 8l9 5 9-5 M12 13v8",
  ruler: "M3 17L17 3l4 4L7 21z M7 13l2 2 M10 10l2 2 M13 7l2 2",
  num: "M5 9h14 M4 15h14 M10 4L8 20 M16 4l-2 16",
  fabric: "M4 4h16v16H4z M4 9h16 M4 14h16 M9 4v16 M14 4v16",
  laser: "M4 20l7-7 M14 4l6 6-7 7-6-6z",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4",
  arrow: "M5 12h14 M13 6l6 6-6 6",
  plus: "M12 5v14 M5 12h14",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12 M18 6L6 18",
  file: "M6 3h8l4 4v14H6z M14 3v4h4",
  doc: "M6 3h8l4 4v14H6z M14 3v4h4 M9 12h6 M9 16h6",
  bag: "M6 7h12l-1 13H7z M9 7a3 3 0 0 1 6 0",
  menu: "M4 7h16 M4 12h16 M4 17h16",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-5A8 8 0 1 1 21 12z",
  mail: "M3 6h18v12H3z M3 7l9 7 9-7",
  video: "M3 7h12v10H3z M15 10l6-3v10l-6-3",
  pin: "M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2",
  upload: "M12 16V4 M7 9l5-5 5 5 M4 20h16",
  grid: "M4 5h7v7H4z M13 5h7v7h-7z M4 14h7v6H4z M13 14h7v6h-7z",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  shop: "M3 9l2-5h14l2 5 M3 9v11h18V9 M3 9h18 M9 20v-6h6v6",
  shirt: "M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3c-1 2-2 3-4 3s-3-1-4-3z",
  ball: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7l4 3-1.5 5h-5L8 10z M12 3v4 M16 10l4.5-1.5 M14.5 15l2.5 4 M9.5 15L7 19 M8 10L3.5 8.5",
  case: "M4 7h16v13H4z M9 7V4h6v3 M4 12h16 M11 12v2h2v-2",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = "ico" }: { name: IconName; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
