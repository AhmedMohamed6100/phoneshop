const PATHS: Record<string, string[]> = {
  home: ['M3 10.8 12 3l9 7.8', 'M5.6 9.6V21h12.8V9.6'],
  inbox: ['M4 13.5 6.6 4h10.8L20 13.5V21H4z', 'M4 13.5h4.4l1.6 2.6h4l1.6-2.6H20'],
  tools: ['M15 4a4.5 4.5 0 0 0-3.8 6.9L4 18.1V20.5h2.4l7.2-7.2A4.5 4.5 0 0 0 20 8.2l-3 3-2.1-2.1 3-3A4.5 4.5 0 0 0 15 4z'],
  users: ['M8.2 11.4a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2z', 'M2 20.4c0-3.2 2.8-5.4 6.2-5.4s6.2 2.2 6.2 5.4', 'M16.2 4.6a3.1 3.1 0 0 1 0 6.2', 'M17.4 15.4c2.9.4 4.6 2.2 4.6 5'],
  box: ['M12 3 3 7.4v9.2L12 21l9-4.4V7.4L12 3z', 'M3 7.4 12 12l9-4.6', 'M12 12v9'],
  phone: ['M7.4 2.6h9.2c.9 0 1.6.7 1.6 1.6v15.6c0 .9-.7 1.6-1.6 1.6H7.4c-.9 0-1.6-.7-1.6-1.6V4.2c0-.9.7-1.6 1.6-1.6z', 'M10 18.4h4'],
  receipt: ['M6 2.8h12v18.4l-3-2-3 2-3-2-3 2V2.8z', 'M9 7.4h6', 'M9 11.4h6'],
  shield: ['M12 3l8 3v5.8c0 4.5-3.2 7.8-8 9.2-4.8-1.4-8-4.7-8-9.2V6l8-3z'],
  cash: ['M2.6 7h18.8v10H2.6z', 'M12 12a2.1 2.1 0 1 0 .01 0z', 'M6 10v4', 'M18 10v4'],
  chart: ['M2.5 20.5h19', 'M5.5 20.5V11', 'M11 20.5V4', 'M16.5 20.5v-6'],
  gear: ['M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z', 'M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1'],
  plus: ['M12 5.5v13', 'M5.5 12h13'],
  print: ['M7 8.4V3.4h10v5', 'M5 8.4h14v8.2h-3v4H8v-4H5z'],
  logout: ['M9.5 4H5v16h4.5', 'M15 8l4 4-4 4', 'M19 12H9.5'],
  check: ['M4.5 12.5l5 5 10-10'],
  truck: ['M2.5 6.5h10v9h-10z', 'M12.5 10h4l3 3v2.5h-7z', 'M6 18.5a1.8 1.8 0 1 0 .01 0z', 'M16.5 18.5a1.8 1.8 0 1 0 .01 0z'],
  building: ['M4 20.5V4.5h9v16', 'M13 9h7v11.5', 'M7 8h3M7 12h3M7 16h3'],
  wrench: ['M14.7 6.3a4 4 0 0 0 5 5L21 21H3l9-9'],
  tag: ['M3.5 3.5h8.2l8.8 8.8-8.2 8.2-8.8-8.8V3.5z', 'M8 8h.01'],
  cart: ['M3 4.5h2.4l2.4 11h10.4', 'M6.6 8h14l-1.6 6H8.2', 'M9.5 19.5a1.3 1.3 0 1 0 .01 0z', 'M17.5 19.5a1.3 1.3 0 1 0 .01 0z'],
};

export default function Icon({ name, size = 18, className = '' }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  const paths = PATHS[name] || PATHS.box;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      style={{ flex: '0 0 auto' }}
    >
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}
