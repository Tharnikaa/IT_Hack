import React from 'react';
import { ALHCClassroom, ALHCStatus } from '../../data/alhcFloorData';

export const STATUS_STYLE: Record<
  ALHCStatus,
  {
    label: string;
    fill: string;
    darkFill: string;
    stroke: string;
    dot: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  available: {
    label: 'Available',
    fill: '#E8F7F0',
    darkFill: '#102C24',
    stroke: '#22A06B',
    dot: '#22A06B',
    badgeBg: 'bg-available-tint',
    badgeText: 'text-on-available-tint',
  },
  occupied: {
    label: 'Occupied',
    fill: '#FFEDEB',
    darkFill: '#2E181D',
    stroke: '#E05252',
    dot: '#E05252',
    badgeBg: 'bg-occupied-tint',
    badgeText: 'text-on-occupied-tint',
  },
  reserved: {
    label: 'Reserved',
    fill: '#FFEFD4',
    darkFill: '#2D2616',
    stroke: '#E9B949',
    dot: '#E9B949',
    badgeBg: 'bg-reserved-tint',
    badgeText: 'text-on-reserved-tint',
  },
  maintenance: {
    label: 'Under Maintenance',
    fill: '#EFF0F9',
    darkFill: '#1E2736',
    stroke: '#8B95A5',
    dot: '#8B95A5',
    badgeBg: 'bg-maintenance-tint',
    badgeText: 'text-on-maintenance-tint',
  },
};

interface ClassroomBlockProps {
  classroom: ALHCClassroom;
  isSelected: boolean;
  isDimmed: boolean;
  isDark: boolean;
  onSelect: (classroom: ALHCClassroom) => void;
  onHover: (classroom: ALHCClassroom | null, clientPos?: { x: number; y: number }) => void;
}

export const ClassroomBlock: React.FC<ClassroomBlockProps> = ({
  classroom,
  isSelected,
  isDimmed,
  isDark,
  onSelect,
  onHover,
}) => {
  const { x, y, width, height } = classroom.position;
  const { side, offset } = classroom.door;
  const cfg = STATUS_STYLE[classroom.status];
  const doorWidth = 28;

  // Compute door opening gap & architectural door swing path
  let doorGap = { x1: 0, y1: 0, x2: 0, y2: 0 };
  let swingPath = '';
  let leafLine = { x1: 0, y1: 0, x2: 0, y2: 0 };

  if (side === 'bottom') {
    const dx = x + offset - doorWidth / 2;
    const dy = y + height;
    doorGap = { x1: dx, y1: dy, x2: dx + doorWidth, y2: dy };
    leafLine = { x1: dx, y1: dy, x2: dx, y2: dy - doorWidth };
    swingPath = `M ${dx} ${dy - doorWidth} A ${doorWidth} ${doorWidth} 0 0 1 ${dx + doorWidth} ${dy}`;
  } else if (side === 'top') {
    const dx = x + offset - doorWidth / 2;
    const dy = y;
    doorGap = { x1: dx, y1: dy, x2: dx + doorWidth, y2: dy };
    leafLine = { x1: dx, y1: dy, x2: dx, y2: dy + doorWidth };
    swingPath = `M ${dx} ${dy + doorWidth} A ${doorWidth} ${doorWidth} 0 0 0 ${dx + doorWidth} ${dy}`;
  } else if (side === 'right') {
    const dx = x + width;
    const dy = y + offset - doorWidth / 2;
    doorGap = { x1: dx, y1: dy, x2: dx, y2: dy + doorWidth };
    leafLine = { x1: dx, y1: dy, x2: dx - doorWidth, y2: dy };
    swingPath = `M ${dx - doorWidth} ${dy} A ${doorWidth} ${doorWidth} 0 0 0 ${dx} ${dy + doorWidth}`;
  } else {
    const dx = x;
    const dy = y + offset - doorWidth / 2;
    doorGap = { x1: dx, y1: dy, x2: dx, y2: dy + doorWidth };
    leafLine = { x1: dx, y1: dy, x2: dx + doorWidth, y2: dy };
    swingPath = `M ${dx + doorWidth} ${dy} A ${doorWidth} ${doorWidth} 0 0 1 ${dx} ${dy + doorWidth}`;
  }

  const bgFill = isDark ? cfg.darkFill : cfg.fill;
  const wallStroke = isSelected ? '#2A9D8F' : isDark ? '#3C4759' : '#142D4E';
  const labelPrimary = isDark ? '#EBF1FF' : '#142D4E';
  const labelSecondary = isDark ? '#A0ACC1' : '#535F72';

  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`${classroom.roomNumber}, Capacity ${classroom.capacity}, ${cfg.label}`}
      onClick={() => !isDimmed && onSelect(classroom)}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !isDimmed) {
          e.preventDefault();
          onSelect(classroom);
        }
      }}
      onMouseEnter={(e) =>
        !isDimmed && onHover(classroom, { x: e.clientX, y: e.clientY })
      }
      onMouseMove={(e) =>
        !isDimmed && onHover(classroom, { x: e.clientX, y: e.clientY })
      }
      onMouseLeave={() => onHover(null)}
      className={`transition-opacity duration-state-change ${
        isDimmed ? 'opacity-25 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      {/* Subtle selection outer halo */}
      {isSelected && (
        <rect
          x={x - 5}
          y={y - 5}
          width={width + 10}
          height={height + 10}
          rx={6}
          fill="none"
          stroke="#2A9D8F"
          strokeWidth={2}
          strokeDasharray="5 3"
        />
      )}

      {/* Room Interior Surface */}
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={3}
        fill={bgFill}
        stroke={wallStroke}
        strokeWidth={isSelected ? 2.5 : 1.75}
      />

      {/* Top accent status bar inside room */}
      <rect x={x + 1} y={y + 1} width={width - 2} height={4} fill={cfg.stroke} opacity={0.85} />

      {/* Door Opening Gap (masks wall line) */}
      <line
        x1={doorGap.x1}
        y1={doorGap.y1}
        x2={doorGap.x2}
        y2={doorGap.y2}
        stroke={isDark ? '#101C2C' : '#FFFFFF'}
        strokeWidth={4}
      />

      {/* Architectural Door Swing Arc & Leaf */}
      <path d={swingPath} fill="none" stroke={labelSecondary} strokeWidth={1} strokeDasharray="3 2" />
      <line
        x1={leafLine.x1}
        y1={leafLine.y1}
        x2={leafLine.x2}
        y2={leafLine.y2}
        stroke={wallStroke}
        strokeWidth={1.5}
      />

      {/* Room Number */}
      <text
        x={x + width / 2}
        y={y + height / 2 - 14}
        textAnchor="middle"
        fill={labelPrimary}
        fontSize={16}
        fontWeight={700}
        fontFamily="Inter, sans-serif"
      >
        {classroom.roomNumber}
      </text>

      {/* Capacity */}
      <text
        x={x + width / 2}
        y={y + height / 2 + 6}
        textAnchor="middle"
        fill={labelSecondary}
        fontSize={12}
        fontWeight={500}
        fontFamily="Inter, sans-serif"
      >
        Capacity: {classroom.capacity}
      </text>

      {/* Status Dot + Label */}
      <g transform={`translate(${x + width / 2}, ${y + height / 2 + 26})`}>
        <circle cx={-38} cy={-4} r={4} fill={cfg.dot} />
        <text
          x={-30}
          y={0}
          textAnchor="start"
          fill={isDark ? '#EBF1FF' : '#172B4D'}
          fontSize={11.5}
          fontWeight={600}
          fontFamily="Inter, sans-serif"
        >
          {cfg.label}
        </text>
      </g>
    </g>
  );
};
