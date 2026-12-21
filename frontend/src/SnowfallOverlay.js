import { useMemo } from 'react';
import { isHolidaySeason } from './holidayGreeting';

const FLAKE_COUNT = 18;

function seededUnit(seed) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function SnowflakeIcon({ variant }) {
  if (variant === 1) {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 2.2v19.6M4.1 6.7l15.8 10.6M19.9 6.7 4.1 17.3"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M12 5.2 10.2 3.6M12 5.2l1.8-1.6M12 18.8l-1.8 1.6M12 18.8l1.8 1.6M6.4 8.1 4.2 7.6M6.4 8.1 5.7 10.4M17.6 15.9l2.2.5M17.6 15.9l.7-2.3M17.6 8.1l2.2-.5M17.6 8.1l.7 2.3M6.4 15.9l-2.2.5M6.4 15.9l-.7-2.3"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === 2) {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 2.4v19.2M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="1.7" fill="currentColor" />
        <path
          d="M12 6.4 9.8 4.8M12 6.4l2.2-1.6M12 17.6l-2.2 1.6M12 17.6l2.2 1.6"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 1.8v20.4M3.4 6.4l17.2 11.2M20.6 6.4 3.4 17.6"
        stroke="currentColor"
        strokeWidth="1.55"
        strokeLinecap="round"
      />
      <path
        d="M12 4.6 9.6 2.8M12 4.6l2.4-1.8M12 19.4l-2.4 1.8M12 19.4l2.4 1.8M5.6 8.2 3.2 7.4M5.6 8.2 4.6 10.6M18.4 15.8l2.4.8M18.4 15.8l1-2.4M18.4 8.2l2.4-.8M18.4 8.2l1 2.4M5.6 15.8 3.2 16.6M5.6 15.8 4.6 13.4"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

function buildFlakes(count) {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const size = 18 + seededUnit(n * 3.1) * 12;
    return {
      id: i,
      variant: Math.floor(seededUnit(n * 8.3) * 3),
      left: `${(seededUnit(n * 1.7) * 100).toFixed(2)}%`,
      size: `${size.toFixed(1)}px`,
      duration: `${(16 + seededUnit(n * 5.3) * 12).toFixed(1)}s`,
      delay: `${(-seededUnit(n * 7.9) * 24).toFixed(1)}s`,
      drift: `${(-22 + seededUnit(n * 2.4) * 44).toFixed(1)}px`,
      spin: `${(120 + seededUnit(n * 6.1) * 220).toFixed(0)}deg`,
      opacity: (0.38 + seededUnit(n * 4.6) * 0.28).toFixed(2),
    };
  });
}

export default function SnowfallOverlay() {
  const flakes = useMemo(() => buildFlakes(FLAKE_COUNT), []);
  if (!isHolidaySeason()) return null;

  return (
    <div className="snowfall-layer" aria-hidden="true">
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className="snowflake"
          style={{
            left: flake.left,
            width: flake.size,
            height: flake.size,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            '--flake-drift': flake.drift,
            '--flake-spin': flake.spin,
            '--flake-opacity': flake.opacity,
          }}
        >
          <SnowflakeIcon variant={flake.variant} />
        </span>
      ))}
    </div>
  );
}
