import React, { useState } from 'react';
import { Booking, Classroom } from '../../types';
import { ALHCStatus } from '../../data/alhcFloorData';
import { STATUS_STYLE } from '../alhc/ClassroomBlock';
import { useTheme } from '../../context/ThemeContext';

interface DeptFloorPlanProps {
  departmentCode: string;
  departmentName: string;
  hodName?: string;
  classrooms: Classroom[];
  getStatus: (classroom: Classroom) => ALHCStatus;
  getActiveBooking: (classroom: Classroom) => Booking | undefined;
  selectedClassroomId: string | null;
  matchingIds: Set<string>;
  zoom: number;
  onSelectClassroom: (classroom: Classroom) => void;
}

const BLUEPRINT_WIDTH = 960;
const BLUEPRINT_HEIGHT = 460;

export const DeptFloorPlan: React.FC<DeptFloorPlanProps> = ({
  departmentCode,
  departmentName,
  hodName,
  classrooms,
  getStatus,
  getActiveBooking,
  selectedClassroomId,
  matchingIds,
  zoom,
  onSelectClassroom,
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const [hovered, setHovered] = useState<{
    classroom: Classroom;
    status: ALHCStatus;
    booking?: Booking;
    pos: { x: number; y: number };
  } | null>(null);

  // Position rooms in a realistic department wing blueprint:
  // Top row: up to 2 rooms + Faculty / HOD wing
  // Central corridor
  // Bottom row: remaining rooms
  const topRooms = classrooms.slice(0, 2);
  const bottomRooms = classrooms.slice(2);

  const renderRoomBlock = (
    c: Classroom,
    x: number,
    y: number,
    w: number,
    h: number,
    doorSide: 'bottom' | 'top'
  ) => {
    const status = getStatus(c);
    const booking = getActiveBooking(c);
    const style = STATUS_STYLE[status];
    const isSelected = selectedClassroomId === c.id;
    const isDimmed = !matchingIds.has(c.id);

    const doorX = x + w / 2 - 18;
    const doorY = doorSide === 'bottom' ? y + h : y;

    return (
      <g
        key={c.id}
        className="cursor-pointer transition-opacity duration-state-change"
        style={{ opacity: isDimmed ? 0.28 : 1 }}
        onClick={() => onSelectClassroom(c)}
        onMouseEnter={(e) =>
          setHovered({
            classroom: c,
            status,
            booking,
            pos: { x: e.clientX, y: e.clientY },
          })
        }
        onMouseMove={(e) =>
          setHovered({
            classroom: c,
            status,
            booking,
            pos: { x: e.clientX, y: e.clientY },
          })
        }
        onMouseLeave={() => setHovered(null)}
      >
        {/* Room body */}
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={6}
          fill={isDark ? style.darkFill : style.fill}
          stroke={isSelected ? '#0EA5A4' : isDark ? '#3B4F6B' : '#1E293B'}
          strokeWidth={isSelected ? 3 : 1.75}
        />

        {/* Top status accent bar */}
        <rect
          x={x + 2}
          y={y + 2}
          width={w - 4}
          height={5}
          rx={3}
          fill={style.dot}
        />

        {/* Door gap & architectural swing arc */}
        <line
          x1={doorX}
          y1={doorY}
          x2={doorX + 36}
          y2={doorY}
          stroke={isDark ? '#101C2C' : '#FFFFFF'}
          strokeWidth={4}
        />
        {doorSide === 'bottom' ? (
          <path
            d={`M ${doorX} ${doorY} L ${doorX} ${doorY - 24} A 24 24 0 0 1 ${doorX + 24} ${doorY}`}
            fill="none"
            stroke={isDark ? '#64748B' : '#94A3B8'}
            strokeWidth={1.1}
            strokeDasharray="3 2"
          />
        ) : (
          <path
            d={`M ${doorX} ${doorY} L ${doorX} ${doorY + 24} A 24 24 0 0 0 ${doorX + 24} ${doorY}`}
            fill="none"
            stroke={isDark ? '#64748B' : '#94A3B8'}
            strokeWidth={1.1}
            strokeDasharray="3 2"
          />
        )}

        {/* Room Code */}
        <text
          x={x + w / 2}
          y={y + h / 2 - 22}
          textAnchor="middle"
          fill={isDark ? '#F1F5F9' : '#0F172A'}
          fontSize="17"
          fontWeight="700"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        >
          {c.roomCode}
        </text>

        {/* Room Type & Capacity */}
        <text
          x={x + w / 2}
          y={y + h / 2 - 2}
          textAnchor="middle"
          fill={isDark ? '#94A3B8' : '#475569'}
          fontSize="11.5"
          fontWeight="500"
        >
          {c.roomType === 'SEMINAR_ROOM' ? 'Seminar Room' : 'Lecture Hall'} • Cap: {c.seatingCapacity}
        </text>

        {/* Status dot + label */}
        <g transform={`translate(${x + w / 2}, ${y + h / 2 + 18})`}>
          <circle cx={-34} cy={-3.5} r={4} fill={style.dot} />
          <text
            x={-25}
            y={0}
            textAnchor="start"
            fill={isDark ? '#E2E8F0' : '#1E293B'}
            fontSize="11.5"
            fontWeight="600"
          >
            {style.label}
          </text>
        </g>

        {/* Active professor if occupied */}
        {booking && (
          <text
            x={x + w / 2}
            y={y + h / 2 + 36}
            textAnchor="middle"
            fill={isDark ? '#FCA5A5' : '#B91C1C'}
            fontSize="10.5"
            fontWeight="600"
          >
            {booking.userName}
          </text>
        )}
      </g>
    );
  };

  return (
    <div className="relative bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline rounded-lg overflow-auto">
      <div
        className="transition-transform duration-surface-enter origin-top-left min-w-[760px]"
        style={{
          transform: `scale(${zoom})`,
          width: `${100 / Math.min(zoom, 1)}%`,
        }}
      >
        <svg
          viewBox={`0 0 ${BLUEPRINT_WIDTH} ${BLUEPRINT_HEIGHT}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={`${departmentName} Department Classroom Floor Plan`}
        >
          <defs>
            <pattern id="dept-minor-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path
                d="M 20 0 L 0 0 0 20"
                fill="none"
                stroke={isDark ? '#1A2B42' : '#EEF2F7'}
                strokeWidth="0.75"
              />
            </pattern>
            <pattern id="dept-major-grid" width="100" height="100" patternUnits="userSpaceOnUse">
              <rect width="100" height="100" fill="url(#dept-minor-grid)" />
              <path
                d="M 100 0 L 0 0 0 100"
                fill="none"
                stroke={isDark ? '#243752' : '#E2E8F0'}
                strokeWidth="1"
              />
            </pattern>
          </defs>

          {/* Canvas */}
          <rect
            width={BLUEPRINT_WIDTH}
            height={BLUEPRINT_HEIGHT}
            fill={isDark ? '#101C2C' : '#FFFFFF'}
          />
          <rect width={BLUEPRINT_WIDTH} height={BLUEPRINT_HEIGHT} fill="url(#dept-major-grid)" />

          {/* Outer Wing Perimeter */}
          <rect
            x={24}
            y={28}
            width={BLUEPRINT_WIDTH - 48}
            height={BLUEPRINT_HEIGHT - 56}
            rx={10}
            fill="none"
            stroke={isDark ? '#334155' : '#0F172A'}
            strokeWidth={2.5}
          />

          {/* Wing Header */}
          <text
            x={44}
            y={52}
            fill={isDark ? '#94A3B8' : '#334155'}
            fontSize="12"
            fontWeight="700"
            letterSpacing="1.2"
          >
            {departmentName.toUpperCase()} ({departmentCode}) — DEPARTMENT WING
          </text>

          {/* North Indicator */}
          <g transform="translate(902, 46)">
            <circle
              cx={0}
              cy={0}
              r={15}
              fill={isDark ? '#16253A' : '#F8FAFC'}
              stroke={isDark ? '#334155' : '#CBD5E1'}
              strokeWidth={1.2}
            />
            <path d="M 0 -9 L 4 4 L 0 1 L -4 4 Z" fill="#0EA5A4" />
            <text
              x={0}
              y={11}
              textAnchor="middle"
              fontSize="7"
              fontWeight="700"
              fill={isDark ? '#94A3B8' : '#475569'}
            >
              N
            </text>
          </g>

          {/* Top Row Classrooms (2 rooms + Dept Office/HOD Cabin) */}
          {topRooms.map((c, idx) =>
            renderRoomBlock(c, 48 + idx * 290, 68, 266, 136, 'bottom')
          )}

          {/* Non-classroom Departmental Office / HOD Cabin */}
          <g>
            <rect
              x={628}
              y={68}
              width={284}
              height={136}
              rx={6}
              fill={isDark ? '#162235' : '#F8FAFC'}
              stroke={isDark ? '#334155' : '#94A3B8'}
              strokeWidth={1.5}
              strokeDasharray="5 3"
            />
            <text
              x={770}
              y={128}
              textAnchor="middle"
              fill={isDark ? '#CBD5E1' : '#334155'}
              fontSize="13"
              fontWeight="700"
            >
              {departmentCode} HOD Office &amp; Faculty Room
            </text>
            {hodName && (
              <text
                x={770}
                y={148}
                textAnchor="middle"
                fill={isDark ? '#94A3B8' : '#64748B'}
                fontSize="11"
              >
                {hodName}
              </text>
            )}
          </g>

          {/* Central Corridor */}
          <rect
            x={48}
            y={214}
            width={864}
            height={42}
            rx={4}
            fill={isDark ? '#132033' : '#F1F5F9'}
            stroke={isDark ? '#273852' : '#CBD5E1'}
            strokeWidth={1}
            strokeDasharray="4 3"
          />
          <text
            x={480}
            y={239}
            textAnchor="middle"
            fill={isDark ? '#64748B' : '#64748B'}
            fontSize="11"
            fontWeight="600"
            letterSpacing="2"
          >
            CENTRAL DEPARTMENT CORRIDOR
          </text>

          {/* Bottom Row Classrooms */}
          {bottomRooms.map((c, idx) =>
            renderRoomBlock(c, 48 + idx * 290, 266, 266, 136, 'top')
          )}

          {/* Staircase / Entry Block when <= 2 bottom rooms */}
          {bottomRooms.length <= 2 && (
            <g>
              <rect
                x={48 + bottomRooms.length * 290}
                y={266}
                width={Math.max(266, 912 - (48 + bottomRooms.length * 290))}
                height={136}
                rx={6}
                fill={isDark ? '#162235' : '#F8FAFC'}
                stroke={isDark ? '#334155' : '#94A3B8'}
                strokeWidth={1.5}
                strokeDasharray="5 3"
              />
              <text
                x={
                  48 +
                  bottomRooms.length * 290 +
                  Math.max(266, 912 - (48 + bottomRooms.length * 290)) / 2
                }
                y={332}
                textAnchor="middle"
                fill={isDark ? '#94A3B8' : '#475569'}
                fontSize="12.5"
                fontWeight="600"
              >
                Main Wing Entrance &amp; Stairwell
              </text>
              <text
                x={
                  48 +
                  bottomRooms.length * 290 +
                  Math.max(266, 912 - (48 + bottomRooms.length * 290)) / 2
                }
                y={350}
                textAnchor="middle"
                fill={isDark ? '#64748B' : '#94A3B8'}
                fontSize="10.5"
              >
                Access to ALHC Walkway
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="fixed z-50 pointer-events-none px-3 py-2 rounded-lg shadow-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-body-sm"
          style={{ left: hovered.pos.x + 14, top: hovered.pos.y + 14 }}
        >
          <div className="font-mono font-semibold text-accent-teal">
            {hovered.classroom.roomCode}
          </div>
          <div className="text-[12px] font-medium">{hovered.classroom.name}</div>
          <div className="text-[11px] text-secondary-text mt-0.5">
            {STATUS_STYLE[hovered.status].label} • Capacity {hovered.classroom.seatingCapacity}
          </div>
          {hovered.booking && (
            <div className="text-[11px] text-occupied mt-0.5 font-medium">
              {hovered.booking.userName} ({hovered.booking.title})
            </div>
          )}
        </div>
      )}
    </div>
  );
};
