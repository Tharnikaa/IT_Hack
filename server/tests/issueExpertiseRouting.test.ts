import { IssueCategory, IssuePriority, IssueStatus } from '@prisma/client';
import { prisma } from '../src/config/db';
import { assignStaffToIssue } from '../src/services/issue.service';

describe('Issue Expertise Routing', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('rejects assigning a complaint to maintenance staff without matching expertise', async () => {
    const mockTx = {
      maintenanceIssue: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'issue-1',
          complaintId: 'CMP-2026-0099',
          status: IssueStatus.PENDING,
          category: IssueCategory.PLUMBING,
          priority: IssuePriority.HIGH,
          reportedBy: 'user-1',
        }),
      },
      maintenanceStaff: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'staff-1',
          userId: 'staff-user-1',
          isAvailable: true,
          maxActiveTasks: 5,
          specializations: [IssueCategory.ELECTRICAL, IssueCategory.PROJECTOR_SMART_BOARD],
          user: { isActive: true, fullName: 'Rajeshwari Devi' },
        }),
      },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation(async (fn: any) => fn(mockTx));

    await expect(
      assignStaffToIssue({
        issueId: 'issue-1',
        staffId: 'staff-1',
        assignedBy: 'admin-1',
      })
    ).rejects.toMatchObject({
      code: 'STAFF_SPECIALTY_MISMATCH',
    });
  });

  it('allows assigning a complaint when staff specializations include the issue category', async () => {
    const mockTx = {
      maintenanceIssue: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'issue-1',
          complaintId: 'CMP-2026-0099',
          status: IssueStatus.PENDING,
          category: IssueCategory.ELECTRICAL,
          priority: IssuePriority.HIGH,
          reportedBy: 'user-1',
        }),
        update: jest.fn().mockResolvedValue({ id: 'issue-1', status: IssueStatus.ASSIGNED }),
      },
      maintenanceStaff: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'staff-1',
          userId: 'staff-user-1',
          isAvailable: true,
          maxActiveTasks: 5,
          specializations: [IssueCategory.ELECTRICAL, IssueCategory.PROJECTOR_SMART_BOARD],
          user: { isActive: true, fullName: 'Rajeshwari Devi' },
        }),
      },
      staffAssignment: {
        count: jest.fn().mockResolvedValue(1),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({ id: 'assign-1' }),
      },
      issueStatusHistory: { create: jest.fn().mockResolvedValue({}) },
      user: { findUnique: jest.fn().mockResolvedValue({ role: 'ADMIN' }) },
      notification: { create: jest.fn().mockResolvedValue({ id: 'notif-1' }) },
    };

    jest.spyOn(prisma, '$transaction').mockImplementation(async (fn: any) => fn(mockTx));

    const result = await assignStaffToIssue({
      issueId: 'issue-1',
      staffId: 'staff-1',
      assignedBy: 'admin-1',
    });

    expect(result.issue.status).toBe(IssueStatus.ASSIGNED);
    expect(mockTx.staffAssignment.create).toHaveBeenCalledTimes(1);
  });
});
