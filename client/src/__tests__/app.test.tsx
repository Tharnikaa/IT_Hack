import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { ApiError } from '../api/client';
import { getTodayDateStr } from '../utils/date';

const mockApi = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  loginStudentByReg: vi.fn(),
  demoLogin: vi.fn(),
  register: vi.fn(),
  getBuildings: vi.fn().mockResolvedValue({ buildings: [] }),
  searchClassrooms: vi.fn().mockResolvedValue({
    classrooms: [
      {
        id: 'room-1',
        roomCode: 'ALHC-101',
        roomNumber: '101',
        floorId: 'floor-1',
        buildingId: 'b-alhc',
        isSharedComplex: true,
        seatingCapacity: 60,
        roomType: 'LECTURE_HALL',
        status: 'ACTIVE',
        facilities: [],
      },
    ],
  }),
  getBookings: vi.fn().mockResolvedValue({ bookings: [] }),
  getIssues: vi.fn().mockResolvedValue({ issues: [] }),
  getNotifications: vi.fn().mockResolvedValue({ items: [], unreadCount: 0 }),
  getStaff: vi.fn().mockResolvedValue({ staff: [] }),
  getUsers: vi.fn().mockResolvedValue({ users: [] }),
  createBooking: vi.fn(),
  createIssue: vi.fn(),
  checkAvailability: vi.fn(),
}));

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: mockApi,
    getAuthToken: () => localStorage.getItem('campus360_token'),
    setAuthToken: (t: string | null) => {
      if (t) localStorage.setItem('campus360_token', t);
      else localStorage.removeItem('campus360_token');
    },
  };
});

import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import { DataProvider, useData } from '../context/DataContext';

describe('Campus360 client', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockApi.getBuildings.mockResolvedValue({ buildings: [] });
    mockApi.searchClassrooms.mockResolvedValue({
      classrooms: [
        {
          id: 'room-1',
          roomCode: 'ALHC-101',
          roomNumber: '101',
          floorId: 'floor-1',
          buildingId: 'b-alhc',
          isSharedComplex: true,
          seatingCapacity: 60,
          roomType: 'LECTURE_HALL',
          status: 'ACTIVE',
          facilities: [],
        },
      ],
    });
    mockApi.getBookings.mockResolvedValue({ bookings: [] });
    mockApi.getIssues.mockResolvedValue({ issues: [] });
    mockApi.getNotifications.mockResolvedValue({ items: [], unreadCount: 0 });
  });

  it('redirects a STUDENT away from /admin to /student', async () => {
    const studentUser = {
      id: 'u-stu-1',
      fullName: 'Divya Krishnan',
      email: 'divya@mitindia.edu',
      role: 'STUDENT',
      departmentCode: 'IT',
      isActive: true,
      avatarInitials: 'DK',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('campus360_token', 'fake-jwt');
    localStorage.setItem('campus360_auth_user', JSON.stringify(studentUser));
    mockApi.me.mockResolvedValue({ user: studentUser });

    window.history.pushState({}, '', '/admin');
    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe('/student');
    });
  });

  it('does not optimistically add a booking when server rejects with 409 conflict and returns alternatives', async () => {
    const facultyUser = {
      id: 'u-fac-1',
      fullName: 'Dr. Anand',
      email: 'anand@mitindia.edu',
      role: 'FACULTY',
      departmentCode: 'IT',
      isActive: true,
      avatarInitials: 'DA',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('campus360_token', 'fake-jwt');
    localStorage.setItem('campus360_auth_user', JSON.stringify(facultyUser));
    mockApi.me.mockResolvedValue({ user: facultyUser });

    const alternatives = {
      sameRoom: [{ startTime: '14:00', endTime: '15:00' }],
      otherRooms: [{ id: 'room-2', roomCode: 'ALHC-102', roomNumber: '102', seatingCapacity: 60 }],
    };
    mockApi.createBooking.mockRejectedValueOnce(
      new ApiError(409, 'Room ALHC-101 is already booked.', 'BOOKING_CONFLICT', { alternatives })
    );

    let capturedCtx!: ReturnType<typeof useData>;
    const Probe: React.FC = () => {
      capturedCtx = useData();
      return <div data-testid="count">{capturedCtx.bookings.length}</div>;
    };

    render(
      <AuthProvider>
        <DataProvider>
          <Probe />
        </DataProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(capturedCtx.classrooms.length).toBe(1);
    });

    let result!: Awaited<ReturnType<typeof capturedCtx.createBooking>>;
    await act(async () => {
      result = await capturedCtx.createBooking({
        classroomId: 'room-1',
        userId: 'u-fac-1',
        userName: 'Dr. Anand',
        userRole: 'FACULTY',
        userDepartmentCode: 'IT',
        title: 'OS Lecture',
        purpose: 'Lecture',
        expectedAttendees: 40,
        bookingDate: getTodayDateStr(),
        startTime: '10:00',
        endTime: '11:00',
      });
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('Room ALHC-101 is already booked.');
    expect(result.alternatives).toEqual(alternatives);
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('uses server-generated complaintId and priority when creating an issue', async () => {
    const studentUser = {
      id: 'u-stu-1',
      fullName: 'Divya Krishnan',
      email: 'divya@mitindia.edu',
      role: 'STUDENT',
      departmentCode: 'IT',
      isActive: true,
      avatarInitials: 'DK',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('campus360_token', 'fake-jwt');
    localStorage.setItem('campus360_auth_user', JSON.stringify(studentUser));
    mockApi.me.mockResolvedValue({ user: studentUser });

    mockApi.createIssue.mockResolvedValueOnce({
      issue: {
        id: 'server-iss-99',
        complaintId: 'CMP-2026-9999',
        reportedBy: 'u-stu-1',
        buildingId: 'b-alhc',
        classroomId: 'room-1',
        locationType: 'CLASSROOM',
        locationDescription: 'ALHC-101',
        category: 'ELECTRICAL',
        priority: 'CRITICAL',
        isSafetyHazard: true,
        makesRoomUnusable: false,
        status: 'PENDING',
        description: 'Sparking socket',
        createdAt: new Date().toISOString(),
      },
    });

    let capturedCtx!: ReturnType<typeof useData>;
    const Probe: React.FC = () => {
      capturedCtx = useData();
      return <div data-testid="issues-count">{capturedCtx.issues.length}</div>;
    };

    render(
      <AuthProvider>
        <DataProvider>
          <Probe />
        </DataProvider>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(capturedCtx.classrooms.length).toBe(1);
    });

    let result!: Awaited<ReturnType<typeof capturedCtx.createIssue>>;
    await act(async () => {
      result = await capturedCtx.createIssue({
        reportedById: 'u-stu-1',
        reportedByName: 'Divya Krishnan',
        reporterRole: 'STUDENT',
        reporterDepartmentCode: 'IT',
        buildingId: 'b-alhc',
        classroomId: 'room-1',
        locationType: 'CLASSROOM',
        locationDescription: 'ALHC-101',
        category: 'ELECTRICAL',
        isSafetyHazard: true,
        makesRoomUnusable: false,
        description: 'Sparking socket',
        images: [],
      });
    });

    expect(result.ok).toBe(true);
    expect(result.issue?.id).toBe('server-iss-99');
    expect(result.issue?.complaintId).toBe('CMP-2026-9999');
    expect(result.issue?.priority).toBe('CRITICAL');
    expect(screen.getByTestId('issues-count').textContent).toBe('1');
  });

  it('computes dynamic today date in YYYY-MM-DD format', () => {
    const today = getTodayDateStr();
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('loads staff profile and displays assigned tasks for MAINTENANCE_STAFF on /staff', async () => {
    const staffUser = {
      id: 'u-staff-1',
      fullName: 'Rajeshwari Devi',
      email: 'rajeshwari@mitindia.edu',
      role: 'MAINTENANCE_STAFF',
      isActive: true,
      avatarInitials: 'RD',
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem('campus360_token', 'fake-jwt');
    localStorage.setItem('campus360_auth_user', JSON.stringify(staffUser));
    mockApi.me.mockResolvedValue({ user: staffUser });
    mockApi.getStaff.mockResolvedValue({
      staff: [
        {
          id: 'st-1',
          userId: 'u-staff-1',
          fullName: 'Rajeshwari Devi',
          email: 'rajeshwari@mitindia.edu',
          specializations: ['ELECTRICAL'],
          isAvailable: true,
          maxActiveTasks: 5,
          activeTasks: 1,
        },
      ],
    });
    mockApi.getIssues.mockResolvedValue({
      issues: [
        {
          id: 'iss-1',
          complaintId: 'CMP-2026-0101',
          reportedBy: 'u-stu-1',
          buildingId: 'b-alhc',
          classroomId: 'room-1',
          locationType: 'CLASSROOM',
          locationDescription: 'ALHC-101',
          category: 'ELECTRICAL',
          priority: 'HIGH',
          status: 'ASSIGNED',
          assignedStaffId: 'st-1',
          assignedStaffName: 'Rajeshwari Devi',
          description: 'Projector power socket not working',
          createdAt: new Date().toISOString(),
        },
      ],
    });

    window.history.pushState({}, '', '/staff');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('CMP-2026-0101')).toBeTruthy();
    });
    expect(mockApi.getStaff).toHaveBeenCalled();
    expect(screen.getByText('Projector power socket not working')).toBeTruthy();
  });
});
