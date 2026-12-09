import React from 'react';

interface CircularProgressRingProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  fontSize?: number;
  trackColor?: string;
  activeColor?: string;
}

export const CircularProgressRing: React.FC<CircularProgressRingProps> = ({
  percentage,
  size = 44,
  strokeWidth = 4.5,
  fontSize = 10,
  trackColor = '#e2e8f0',
  activeColor,
}) => {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(percentage) ? percentage : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const autoColor =
    activeColor ??
    (clamped >= 70
      ? '#16a34a'
      : clamped >= 50
        ? '#0e63d6'
        : clamped >= 35
          ? '#d97706'
          : '#dc2626');

  const displayPct = Math.round(clamped);

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={autoColor}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-bold tabular-nums"
        style={{
          fontSize: `${fontSize}px`,
          color: clamped === 0 ? '#64748b' : '#0f172a',
        }}
      >
        {displayPct}%
      </span>
    </div>
  );
};
