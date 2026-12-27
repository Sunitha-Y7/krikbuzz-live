import { useId } from 'react';

interface BrandMarkProps {
  className?: string;
  spinSeam?: boolean;
  tile?: boolean;
}

/**
 * Original Krikbuzz Live cricket-ball-seam emblem.
 * Uses only existing Midnight Stadium theme tokens.
 */
export function BrandMark({
  className = 'w-7 h-7',
  spinSeam = false,
  tile = true,
}: BrandMarkProps) {
  const clipId = useId();

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="32" cy="32" r={tile ? '19' : '24.8'} />
        </clipPath>
      </defs>

      {tile && (
        <>
          <rect width="64" height="64" rx="14" fill="#100D1C" />
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="12"
            stroke="#342A49"
            strokeWidth="1.25"
          />
        </>
      )}

      {/* Cricket ball sphere */}
      <circle
        cx="32"
        cy="32"
        r={tile ? '20' : '26'}
        fill="#1C172B"
        stroke="#C4B5FD"
        strokeWidth={tile ? '2' : '2.25'}
      />

      {/* Raised double-stitched seam */}
      <g clipPath={`url(#${clipId})`}>
        <g
          className={spinSeam ? 'seam-spin' : undefined}
          style={{ transformOrigin: '32px 32px' }}
        >
          <g transform="rotate(38 32 32)">
            <rect
              x="27.2"
              y="2"
              width="9.6"
              height="60"
              fill="#8B5CF6"
              opacity="0.22"
            />
            <path
              d="M28.8 4 V60"
              stroke="#F8FAFC"
              strokeWidth="1.4"
              strokeDasharray="2.3 2"
              strokeLinecap="round"
            />
            <path
              d="M32 3 V61"
              stroke="#FF6482"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M35.2 4 V60"
              stroke="#F8FAFC"
              strokeWidth="1.4"
              strokeDasharray="2.3 2"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>

      {/* Crisp floodlight rim highlight */}
      <path
        d={
          tile
            ? 'M18.5 25.5 A15.5 15.5 0 0 1 28 16.5'
            : 'M14.5 24 A20 20 0 0 1 27 12'
        }
        stroke="#C4B5FD"
        strokeWidth={tile ? '1.4' : '1.75'}
        strokeLinecap="round"
        opacity="0.65"
      />
    </svg>
  );
}
