/** Mochi, the mascot. One drawing with a few moods, so every screen uses the same cat. */
export type Mood = "happy" | "joy" | "curious" | "worried" | "sleepy" | "love";

export function Mochi({ mood = "happy", size = 96, title }: { mood?: Mood; size?: number; title?: string }) {
  const stroke = "#3B2A3A";
  const eyes = {
    happy: (
      <>
        <circle cx="36" cy="52" r="5" fill={stroke} />
        <circle cx="64" cy="52" r="5" fill={stroke} />
        <circle cx="37.5" cy="50.5" r="1.6" fill="#fff" />
        <circle cx="65.5" cy="50.5" r="1.6" fill="#fff" />
      </>
    ),
    curious: (
      <>
        <circle cx="36" cy="52" r="5" fill={stroke} />
        <circle cx="64" cy="52" r="5" fill={stroke} />
      </>
    ),
    worried: (
      <>
        <circle cx="36" cy="53" r="4.5" fill={stroke} />
        <circle cx="64" cy="53" r="4.5" fill={stroke} />
        <path d="M29 44l10 3M71 44l-10 3" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
      </>
    ),
    joy: <path d="M30 53q6-9 12 0M58 53q6-9 12 0" fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round" />,
    love: <path d="M30 53q6-9 12 0M58 53q6-9 12 0" fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round" />,
    sleepy: <path d="M30 52q6 5 12 0M58 52q6 5 12 0" fill="none" stroke={stroke} strokeWidth="3.6" strokeLinecap="round" />,
  }[mood];
  const mouth = {
    happy: <path d="M44 62q6 6 12 0" fill="none" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />,
    curious: <ellipse cx="50" cy="65" rx="4" ry="4.5" fill={stroke} />,
    worried: <path d="M44 67q6-5 12 0" fill="none" stroke={stroke} strokeWidth="3.2" strokeLinecap="round" />,
    joy: <path d="M43 61q7 10 14 0z" fill="#FF9DBB" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />,
    love: <path d="M43 61q7 10 14 0z" fill="#FF9DBB" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />,
    sleepy: <path d="M45 63q5 4 10 0" fill="none" stroke={stroke} strokeWidth="3" strokeLinecap="round" />,
  }[mood];
  return (
    <svg width={size} height={(size * 94) / 100} viewBox="0 0 100 94" role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path d="M24 34L20 12l20 12z" fill="#fff" stroke={stroke} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M76 34l4-22-20 12z" fill="#fff" stroke={stroke} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M25.500 29.500L23.500 18l10 6.500z" fill="#FF9DBB" />
      <path d="M74.500 29.500L76.500 18l-10 6.500z" fill="#FF9DBB" />
      <ellipse cx="50" cy="54" rx="38" ry="32" fill="#fff" stroke={stroke} strokeWidth="3.5" />
      {eyes}
      <ellipse cx="26" cy="63" rx="7" ry="4.5" fill="#FF9DBB" />
      <ellipse cx="74" cy="63" rx="7" ry="4.5" fill="#FF9DBB" />
      {mouth}
      {mood === "love" && (
        <path d="M50 92c-13-8-15-17-8-20.500 4-1.800 7 .500 8 3.500 1-3 4-5.300 8-3.500 7 3.500 5 12.500-8 20.500z" fill="#FF6F9C" stroke={stroke} strokeWidth="3" strokeLinejoin="round" />
      )}
    </svg>
  );
}
