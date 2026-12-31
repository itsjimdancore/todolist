'use client';
// The printed parts of the New Year card
export const WaxSeal = ({ className = '' }) => <img className={`ny-wax ${className}`} src="/christmas/seal.webp" alt="" draggable={false} />;

// the front: Nairobi, as it is behind the countdown at midnight (photo: Nbi101, CC BY-SA 4.0, see the README)
export function CardFront({ year }) {
  return (
    <svg className="ny-front" viewBox="0 0 440 640" role="img" aria-label={`The front of the card: fireworks over Nairobi at night, and the year ${year}`}>
      <defs>
        <linearGradient id="ny-foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c99b4c" /><stop offset=".3" stopColor="#fff0c4" /><stop offset=".5" stopColor="#d9ac5c" /><stop offset=".75" stopColor="#fbe6ae" /><stop offset="1" stopColor="#bd8c3c" /></linearGradient>
        <linearGradient id="ny-shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".5" stopColor="#060b1c" stopOpacity="0" /><stop offset=".86" stopColor="#060b1c" stopOpacity=".92" /></linearGradient>
      </defs>
      <rect width="440" height="640" fill="#0a1126" />
      <image href="/newyear/card-front.webp" width="440" height="640" preserveAspectRatio="xMidYMid slice" />
      <rect width="440" height="640" fill="url(#ny-shade)" />
      <rect x="18" y="18" width="404" height="604" rx="2" fill="none" stroke="url(#ny-foil)" strokeWidth="2" />
      <text className="ny-front-year" x="220" y="548" textAnchor="middle" fill="url(#ny-foil)">{year}</text>
      <text className="ny-front-words" x="220" y="590" textAnchor="middle" fill="#fff3d6">Happy New Year</text>
    </svg>
  );
}
