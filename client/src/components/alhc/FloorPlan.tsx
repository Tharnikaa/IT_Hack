import React, { useState } from 'react';
import {
  ALHCClassroom,
  ALHCFloorNumber,
  ALHC_BLUEPRINT_HEIGHT,
  ALHC_BLUEPRINT_WIDTH,
  ALHC_FLOORS,
} from '../../data/alhcFloorData';
import { ClassroomBlock, STATUS_STYLE } from './ClassroomBlock';
import { useTheme } from '../../context/ThemeContext';

interface FloorPlanProps {
  floor: ALHCFloorNumber;
  classrooms: ALHCClassroom[];
  selectedClassroomId: string | null;
  matchingIds: Set<string>;
  zoom: number;
  onSelectClassroom: (classroom: ALHCClassroom) => void;
  onSelectFloor: (floor: ALHCFloorNumber) => void;
}

export const FloorPlan: React.FC<FloorPlanProps> = ({
  floor,
  classrooms,
  selectedClassroomId,
  matchingIds,
  zoom,
  onSelectClassroom,
  onSelectFloor,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [hovered, setHovered] = useState<{
    classroom: ALHCClassroom;
    pos: { x: number; y: number };
  } | null>(null);

  const floorMeta = ALHC_FLOORS.find((f) => f.floor === floor);

  return (
    <div className="relative flex flex-col lg:flex-row gap-4 items-stretch">
      {/* Vertical Building-Floor Navigation Indicator (Side Elevation) */}
      <div className="lg:w-28 shrink-0 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg p-3 flex lg:flex-col justify-between gap-2">
        <div className="hidden lg:block text-[11px] uppercase tracking-wider font-semibold text-secondary-text text-center pb-1 border-b border-light-outline dark:border-dark-outline">
          ALHC Levels
        </div>
        <div className="flex lg:flex-col-reverse gap-1.5 flex-1 justify-center">
          {ALHC_FLOORS.map((lvl) => {
            const active = lvl.floor === floor;
            return (
              <button
                key={lvl.floor}
                type="button"
                onClick={() => onSelectFloor(lvl.floor)}
                className={`flex-1 lg:flex-none flex items-center justify-between gap-2 px-2.5 py-2 rounded-DEFAULT border text-left transition-all duration-state-change ${
                  active
                    ? 'bg-primary-navy text-white border-primary-navy dark:bg-accent-teal dark:text-on-accent-teal dark:border-accent-teal font-semibold'
                    : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline dark:border-dark-outline text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-accent-teal'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold">L{lvl.shortLabel}</span>
                <span className="text-[11px] truncate hidden sm:inline">
                  {lvl.floor === 0 ? 'Ground' : `Floor ${lvl.floor}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Architectural Blueprint Viewport */}
      <div className="flex-1 bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-auto relative">
        <div
          className="transition-transform duration-surface-enter origin-top-left min-w-[760px]"
          style={{
            transform: `scale(${zoom})`,
            width: `${100 / Math.min(zoom, 1)}%`,
          }}
        >
          <svg
            viewBox={`0 0 ${ALHC_BLUEPRINT_WIDTH} ${ALHC_BLUEPRINT_HEIGHT}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={`Abdul Kalam Lecture Complex ${floorMeta?.label} Architectural Floor Plan`}
          >
            <defs>
              {/* Subtle Architectural Grid */}
              <pattern id="alhc-minor-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path
                  d="M 20 0 L 0 0 0 20"
                  fill="none"
                  stroke={isDark ? '#1A2B42' : '#EEF2F7'}
                  strokeWidth="0.75"
                />
              </pattern>
              <pattern id="alhc-major-grid" width="100" height="100" patternUnits="userSpaceOnUse">
                <rect width="100" height="100" fill="url(#alhc-minor-grid)" />
                <path
                  d="M 100 0 L 0 0 0 100"
                  fill="none"
                  stroke={isDark ? '#243752' : '#E2E8F0'}
                  strokeWidth="1"
                />
              </pattern>
            </defs>

            {/* Blueprint Canvas Background */}
            <rect
              width={ALHC_BLUEPRINT_WIDTH}
              height={ALHC_BLUEPRINT_HEIGHT}
              fill={isDark ? '#101C2C' : '#FFFFFF'}
            />
            <rect width={ALHC_BLUEPRINT_WIDTH} height={ALHC_BLUEPRINT_HEIGHT} fill="url(#alhc-major-grid)" />

            {/* North Direction Indicator */}
            <g transform="translate(908, 34)">
              <circle
                cx={0}
                cy={0}
                r={18}
                fill={isDark ? '#142336' : '#F5F7FA'}
                stroke={isDark ? '#3C4759' : '#D0D7E2'}
                strokeWidth={1.2}
              />
              <polygon points="0,-12 -4,2 0,-1 4,2" fill="#2A9D8F" />
              <text
                x={0}
                y={12}
                textAnchor="middle"
                fontSize={9}
                fontWeight={700}
                fill={isDark ? '#EBF1FF' : '#142D4E'}
              >
                N
              </text>
            </g>

            {/* Top Blueprint Title Strip */}
            <text
              x={56}
              y={34}
              fontSize={12}
              fontWeight={600}
              letterSpacing={0.6}
              fill={isDark ? '#A0ACC1' : '#535F72'}
              fontFamily="Inter, sans-serif"
            >
              ABDUL KALAM LECTURE COMPLEX (ALHC) — {floorMeta?.label.toUpperCase()}
            </text>

            {/* Outer Building Structural Wall */}
            <rect
              x={56}
              y={48}
              width={848}
              height={506}
              rx={4}
              fill="none"
              stroke={isDark ? '#4B5B73' : '#142D4E'}
              strokeWidth={3}
            />

            {/* Central Horizontal Corridor Zone */}
            <rect
              x={260}
              y={214}
              width={440}
              height={172}
              fill={isDark ? '#142336' : '#F5F7FA'}
              stroke={isDark ? '#2C3D55' : '#D0D7E2'}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
            <text
              x={480}
              y={296}
              textAnchor="middle"
              fontSize={13}
              fontWeight={600}
              letterSpacing={2.5}
              fill={isDark ? '#758195' : '#8B95A5'}
              fontFamily="Inter, sans-serif"
            >
              CENTRAL CORRIDOR
            </text>
            <text
              x={480}
              y={316}
              textAnchor="middle"
              fontSize={10.5}
              fill={isDark ? '#5C6B82' : '#9AA4B2'}
              fontFamily="Inter, sans-serif"
            >
              Main Circulation Spine
            </text>

            {/* Entrance Foyer */}
            <rect
              x={424}
              y={392}
              width={112}
              height={162}
              fill={isDark ? '#142336' : '#F5F7FA'}
              stroke={isDark ? '#2C3D55' : '#D0D7E2'}
              strokeWidth={1}
            />

            {/* Main Entrance Opening on South Wall */}
            <line
              x1={436}
              y1={554}
              x2={524}
              y2={554}
              stroke={isDark ? '#101C2C' : '#FFFFFF'}
              strokeWidth={6}
            />
            <rect
              x={424}
              y={542}
              width={112}
              height={24}
              rx={4}
              fill="#142D4E"
              stroke="#2A9D8F"
              strokeWidth={1.5}
            />
            <text
              x={480}
              y={558}
              textAnchor="middle"
              fontSize={10.5}
              fontWeight={700}
              letterSpacing={1}
              fill="#FFFFFF"
              fontFamily="Inter, sans-serif"
            >
              MAIN ENTRANCE
            </text>

            {/* 7 Classroom Blocks */}
            <g key={`floor-${floor}`} className="transition-opacity duration-surface-enter">
              {classrooms.map((room) => (
                <ClassroomBlock
                  key={room.id}
                  classroom={room}
                  isSelected={selectedClassroomId === room.id}
                  isDimmed={!matchingIds.has(room.id)}
                  isDark={isDark}
                  onSelect={onSelectClassroom}
                  onHover={(c, pos) => setHovered(c && pos ? { classroom: c, pos } : null)}
                />
              ))}
            </g>
          </svg>
        </div>
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-2 rounded-DEFAULT bg-deep-navy text-white shadow-lg border border-white/10 text-body-sm"
          style={{
            left: hovered.pos.x + 14,
            top: hovered.pos.y + 14,
          }}
        >
          <div className="font-semibold flex items-center gap-2">
            <span>{hovered.classroom.roomNumber}</span>
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: STATUS_STYLE[hovered.classroom.status].dot }}
            />
          </div>
          <div className="text-[12px] text-white/80">
            Capacity: {hovered.classroom.capacity} • {STATUS_STYLE[hovered.classroom.status].label}
          </div>
        </div>
      )}
    </div>
  );
};
