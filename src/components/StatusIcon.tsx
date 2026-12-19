import type { StatusKey } from '../types';

export function StatusIcon({ status, color = 'currentColor', size = 20 }: { status: StatusKey; color?: string; size?: number }) {
  const svgStyle = { display: 'block', flexShrink: 0, width: size, height: size } as const;
  if (status === 'work') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0" style={svgStyle}>
        <circle cx="12" cy="12" r="11" fill="#ffffff" />
        <path
          d="M6.5 12.5l3.7 3.7 7.3-7.6"
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (status === 'sick') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0" style={svgStyle}>
        <circle cx="12" cy="12" r="11" fill="#ffffff" />
        <path d="M8 8l8 8M16 8l-8 8" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (status === 'personal') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0" style={svgStyle}>
        <circle cx="12" cy="12" r="11" fill="#ffffff" />
        <path
          d="M7 8.5h10v8.5H7zM9.5 8.5V7a2.5 2.5 0 0 1 5 0v1.5"
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className="shrink-0" style={svgStyle}>
      <circle cx="12" cy="12" r="11" fill="#ffffff" />
      <path
        d="M12 5.5l6 3v1.5H6V8.5zM8 11.5v5M12 11.5v5M16 11.5v5M6 18h12"
        fill="none"
        stroke={color}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function InfographicAvatarFallback({ name }: { name: string }) {
  const female = /^\s*(นางสาว|นาง|น\.ส\.)/.test(name || '');
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="w-full h-full block" style={{ width: '100%', height: '100%', display: 'block' }}>
      <circle cx="32" cy="32" r="31" fill="#bfe3f7" stroke="#ffffff" strokeWidth="2" />
      <path d="M9 54c3-9 12-13 23-13s20 4 23 13a31 31 0 0 1-46 0z" fill="#26394f" />
      {female && (
        <path d="M20 29c-2-13 4-20 12-20s14 7 12 20v9c0 2-4 3-5 1V31H25v8c-1 2-5 1-5-1z" fill="#7a4a2b" />
      )}
      <rect x="27" y="35" width="10" height="9" rx="3" fill="#eebd96" />
      <path d="M27 42l5 8 5-8z" fill="#ffffff" />
      <ellipse cx="32" cy="28" rx="10" ry="11" fill="#f6cba7" />
      {female ? (
        <path d="M21.5 25c3-8 18-8 21 0-6-3-15-3-21 0z" fill="#7a4a2b" />
      ) : (
        <path d="M21 26c-1-10 5-15 11-15s12 5 11 15c-3-4-7-6-11-6s-8 2-11 6z" fill="#2b2b33" />
      )}
      <circle cx="28" cy="29" r="1.3" fill="#26394f" />
      <circle cx="36" cy="29" r="1.3" fill="#26394f" />
      <path d="M29 34q3 2.5 6 0" fill="none" stroke="#b5543f" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}
