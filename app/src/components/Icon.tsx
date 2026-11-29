const paths = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  check: "M5 12l5 5 9-10",
  share: "M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 002 2h10a2 2 0 002-2v-5",
  lock: "M6.500 11h11a1.500 1.500 0 011.500 1.500v6a1.500 1.500 0 01-1.500 1.500h-11A1.500 1.500 0 015 18.500v-6A1.500 1.500 0 016.500 11zM8 11V8a4 4 0 018 0v3",
  face: "M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2M9 10v1.500M15 10v1.500M9.500 15.500q2.500 2 5 0",
  heart: "M12 20s-7-4.500-7-10a4 4 0 017-2.500A4 4 0 0119 10c0 5.500-7 10-7 10z",
  link: "M10 14a4 4 0 005.700 0l3-3a4 4 0 00-5.700-5.700l-1 1M14 10a4 4 0 00-5.700 0l-3 3a4 4 0 005.700 5.700l1-1",
  note: "M5 5h14v10H10l-5 4zM9 9h6M9 12h4",
  jar: "M7 9h10l-1 11H8zM6 6h12v3H6zM10 13v3M14 13v3",
  page: "M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM9 8h6M9 12h6",
  coin: "M12 3.500a8.500 8.500 0 100 17 8.500 8.500 0 000-17zM12 7.500v9M14.500 10q0-2-2.500-2t-2.500 2 2.500 2 2.500 2-2.500 2-2.500-2",
  person: "M12 5a4 4 0 100 8 4 4 0 000-8zM4.500 20a7.500 7.500 0 0115 0",
  search: "M11 4.500a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM16 16l4.500 4.500",
  phone: "M9 3h6a2 2 0 012 2v14a2 2 0 01-2 2H9a2 2 0 01-2-2V5a2 2 0 012-2zM11 17.500h2",
  star: "M12 3l2.600 5.600 6 .700-4.500 4.200 1.200 6-5.300-3-5.300 3 1.200-6L3.400 9.300l6-.700z",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  eye: "M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12zM12 9.500a2.500 2.500 0 100 5 2.500 2.500 0 000-5z",
  copy: "M9 9h10v11H9zM5 15V4h10",
  calendar: "M7 6h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V9a3 3 0 013-3zM4 11h16M9 3v5M15 3v5",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  out: "M14 5h5v5M19 5l-8 8M11 6H6a1 1 0 00-1 1v11a1 1 0 001 1h11a1 1 0 001-1v-5",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20, stroke = 2.600 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
