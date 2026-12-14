const PATHS: Record<string, string[]> = {
  bag: ['M4 8h16l1 13H3L4 8z','M8 10V6a4 4 0 0 1 8 0v4','M9 14c.7 3 5.3 3 6 0'],
  today: ['M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  map: ['M4 21V9l5-4 5 4v12', 'M14 21V5h6v16', 'M2 21h20', 'M8 12h2M8 16h2M17 9h.01M17 13h.01M17 17h.01'],
  cards: ['M7 4h11a2 2 0 0 1 2 2v11', 'M4 8h11a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z'],
  phrases: ['M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z', 'M9 9h5M9 13h5'],
  solo: ['M3 7l17-4 1 4-17 4zM4 11h17v9H4z', 'M8 6l3 3m3-4 3 3M11 14l3 1.5-3 1.5z'],
  topik: ['M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z'],
  close: ['M6 6l12 12M18 6L6 18'],
  keyboard: ['M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z','M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8'],
  send: ['M12 20V4M5 11l7-7 7 7'],
  mic: ['M9 5a3 3 0 0 1 6 0v6a3 3 0 1 1-6 0z', 'M5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6'],
  speaker: ['M4 10v4h4l5 4V6L8 10z', 'M16 9a4 4 0 0 1 0 6'],
  replay: ['M4 10a8 8 0 1 1 1 7M4 4v6h6'],
  next: ['M5 5l10 7-10 7zM19 5v14'],
  pause: ['M8 5v14M16 5v14'],
  headphones: ['M3 14v-2a9 9 0 0 1 18 0v2M3 14a2 2 0 0 1 2-2h2v8H5a2 2 0 0 1-2-2zM21 14a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2z'],
  play: ['M8 5l11 7-11 7z'],
  stop: ['M7 7h10v10H7z'],
  chevron: ['M9 5l7 7-7 7'],
  check: ['M5 12l5 5 9-10'],
  flag: ['M5 21V4', 'M5 4h11l-2 4 2 4H5'],
  gear: ['M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3.9a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.5a7.6 7.6 0 0 0-2.6 1.5l-2.3-.9-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-.9a7.6 7.6 0 0 0 2.6 1.5l.5 2.5h4l.5-2.5a7.6 7.6 0 0 0 2.6-1.5l2.3.9 2-3.4z'],
  flame: ['M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z'],
  clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 7v5l3 2'],
  book: ['M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z', 'M9 9h5'],
  back: ['M15 5l-7 7 7 7'],
  expand: ['M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'],
  person: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v5M12 8h.01'],
};

export function Icon({ name, size = 22, stroke = 2 }: { name: keyof typeof PATHS | string; size?: number; stroke?: number }) {
  const paths = PATHS[name] ?? [];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
