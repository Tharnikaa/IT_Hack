const TOKEN_KEY = 'campus360_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers);

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(
      res.status,
      (data as { error?: string }).error ?? `Request failed (${res.status})`,
      (data as { code?: string }).code,
      (data as { details?: unknown }).details
    );
  }

  return data as T;
}

export const api = {
  // Auth
  login: (identifier: string, password: string) =>
    request<{ token: string; user: Record<string, unknown> }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    }),
  loginStudentByReg: (regNumber: string) =>
    request<{ token: string; user: Record<string, unknown> }>('/api/auth/student-reg', {
      method: 'POST',
      body: JSON.stringify({ regNumber }),
    }),
  demoLogin: (payload: { email?: string; role?: string; departmentCode?: string }) =>
    request<{ token: string; user: Record<string, unknown> }>('/api/auth/demo-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  register: (payload: { fullName: string; email: string; password: string; department?: string; phone?: string }) =>
    request<{ token: string; user: Record<string, unknown> }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request<{ user: Record<string, unknown> }>('/api/auth/me'),

  // Buildings & Floors
  getBuildings: () => request<{ buildings: unknown[] }>('/api/buildings'),
  getFloorMap: (floorId: string, params?: { date?: string; startTime?: string; endTime?: string }) => {
    const qs = new URLSearchParams();
    if (params?.date) qs.set('date', params.date);
    if (params?.startTime) qs.set('startTime', params.startTime);
    if (params?.endTime) qs.set('endTime', params.endTime);
    const q = qs.toString();
    return request<Record<string, unknown>>(`/api/floors/${floorId}/map${q ? `?${q}` : ''}`);
  },

  // Classrooms & Facilities
  getFacilities: () => request<{ facilities: unknown[] }>('/api/facilities'),
  searchClassrooms: (params: Record<string, string | number | boolean | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return request<{ classrooms: unknown[] }>(`/api/classrooms?${qs.toString()}`);
  },
  getClassroomSchedule: (classroomId: string, date?: string) =>
    request<{ date: string; bookings: unknown[] }>(
      `/api/classrooms/${classroomId}/schedule${date ? `?date=${date}` : ''}`
    ),

  // Bookings
  getBookings: (params?: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
    }
    return request<{ bookings: unknown[] }>(`/api/bookings?${qs.toString()}`);
  },
  checkAvailability: (payload: {
    classroomId: string;
    bookingDate: string;
    startTime: string;
    endTime: string;
  }) =>
    request<Record<string, unknown>>('/api/bookings/check-availability', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createBooking: (
    payload: {
      classroomId: string;
      title: string;
      purpose?: string;
      expectedAttendees?: number;
      bookingDate: string;
      startTime: string;
      endTime: string;
    },
    idempotencyKey?: string
  ) =>
    request<{ booking: unknown }>('/api/bookings', {
      method: 'POST',
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      body: JSON.stringify(payload),
    }),
  cancelBooking: (bookingId: string, reason?: string) =>
    request<{ booking: unknown }>(`/api/bookings/${bookingId}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }),
  approveBooking: (bookingId: string) =>
    request<{ booking: unknown }>(`/api/bookings/${bookingId}/approve`, {
      method: 'PATCH',
    }),
  rejectBooking: (bookingId: string, reason: string) =>
    request<{ booking: unknown }>(`/api/bookings/${bookingId}/reject`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }),
  updateClassroomStatus: (
    classroomId: string,
    payload: {
      status: 'ACTIVE' | 'UNDER_MAINTENANCE';
      maintenanceUntil?: string;
      confirmCancelBookings?: boolean;
      reason?: string;
    }
  ) =>
    request<{ classroom: unknown; cancelledBookingsCount?: number }>(`/api/classrooms/${classroomId}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // Maintenance Issues
  checkPhoto: (formData: FormData) =>
    request<{ containsHumanOrFace: boolean; reason?: string; checkedBy: 'gemini' | 'skipped' }>(
      '/api/issues/check-photo',
      {
        method: 'POST',
        body: formData,
      }
    ),
  classifyIssue: (formData: FormData) =>
    request<Record<string, unknown>>('/api/issues/classify', {
      method: 'POST',
      body: formData,
    }),
  checkDuplicateIssues: (params: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    return request<{ duplicates: unknown[] }>(`/api/issues/duplicates?${qs.toString()}`);
  },
  getIssues: (params?: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
    }
    return request<{ issues: unknown[] }>(`/api/issues?${qs.toString()}`);
  },
  createIssue: (formData: FormData) =>
    request<{ issue: unknown }>('/api/issues', {
      method: 'POST',
      body: formData,
    }),
  trackComplaint: (complaintId: string) =>
    request<{ issue: unknown }>(`/api/issues/track/${encodeURIComponent(complaintId)}`),
  assignStaff: (issueId: string, payload: { staffId: string; deadline?: string; overrideWorkload?: boolean }) =>
    request<Record<string, unknown>>(`/api/issues/${issueId}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateIssueStatus: (issueId: string, formData: FormData) =>
    request<{ issue: unknown }>(`/api/issues/${issueId}/status`, {
      method: 'PATCH',
      body: formData,
    }),
  reopenIssue: (issueId: string, note?: string) =>
    request<{ issue: unknown }>(`/api/issues/${issueId}/reopen`, {
      method: 'PATCH',
      body: JSON.stringify({ note }),
    }),
  declineAssignment: (assignmentId: string, reason: string) =>
    request<Record<string, unknown>>(`/api/assignments/${assignmentId}/decline`, {
      method: 'PATCH',
      body: JSON.stringify({ reason }),
    }),
  getStaff: () => request<{ staff: unknown[] }>('/api/staff'),
  getUsers: () => request<{ users: unknown[] }>('/api/users'),
  getStaffSuggestions: (issueId: string) =>
    request<{ issueId: string; suggestions: unknown[] }>(`/api/staff/suggestions?issueId=${encodeURIComponent(issueId)}`),
  importStudentsExcel: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{
      importedCount: number;
      updatedCount: number;
      skippedCount: number;
      totalProcessed: number;
      errors: Array<{ row: number; reason: string }>;
    }>('/api/users/import-students', {
      method: 'POST',
      body: fd,
    });
  },
  getMaintenanceTrends: (days = 14) =>
    request<Record<string, unknown>>(`/api/analytics/maintenance-trends?days=${days}`),
  getStaffPerformance: () =>
    request<Record<string, unknown>>('/api/analytics/staff-performance'),

  // Analytics & Notifications
  getAnalyticsOverview: () => request<Record<string, unknown>>('/api/analytics/overview'),
  getUtilization: (from?: string, to?: string) => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    return request<Record<string, unknown>>(`/api/analytics/utilization?${qs.toString()}`);
  },
  getNotifications: () => request<{ items: unknown[]; unreadCount: number }>('/api/notifications'),
  markNotificationRead: (id: string) =>
    request<{ message: string }>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    request<{ message: string }>('/api/notifications/read-all', { method: 'PATCH' }),

  // Spam Review & Registration Guards
  getRegisterToken: () => request<{ formToken: string }>('/api/auth/register-token'),
  getSpamQueue: () => request<{ queue: unknown[] }>('/api/admin/spam-queue'),
  getSpamStats: () => request<Record<string, unknown>>('/api/admin/spam/stats'),
  reviewSpamIssue: (issueId: string, verdict: 'NOT_SPAM' | 'SPAM', note?: string) =>
    request<{ issue: unknown }>(`/api/issues/${issueId}/spam-review`, {
      method: 'PATCH',
      body: JSON.stringify({ verdict, note }),
    }),
  appealSpamIssue: (issueId: string, reason?: string) =>
    request<{ issue: unknown }>(`/api/issues/${issueId}/appeal`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  setUserReportingBlock: (userId: string, blockedUntil: string | null, resetStrikes?: boolean) =>
    request<{ user: unknown }>(`/api/users/${userId}/reporting-block`, {
      method: 'PATCH',
      body: JSON.stringify({ blockedUntil, resetStrikes }),
    }),
};
