import { IssueStatus } from '@prisma/client';
import { canTransitionIssue } from '../src/services/issue.service';

describe('Issue Status Finite State Machine (M5)', () => {
  it('allows core MVP lifecycle transitions', () => {
    expect(canTransitionIssue(IssueStatus.PENDING, IssueStatus.ASSIGNED, 'ADMIN')).toBe(true);
    expect(canTransitionIssue(IssueStatus.ASSIGNED, IssueStatus.IN_PROGRESS, 'ASSIGNED_STAFF')).toBe(true);
    expect(canTransitionIssue(IssueStatus.IN_PROGRESS, IssueStatus.RESOLVED, 'ASSIGNED_STAFF')).toBe(true);
    expect(canTransitionIssue(IssueStatus.RESOLVED, IssueStatus.CLOSED, 'ADMIN')).toBe(true);
  });

  it('prevents staff from moving IN_PROGRESS directly back to PENDING', () => {
    expect(canTransitionIssue(IssueStatus.IN_PROGRESS, IssueStatus.PENDING, 'ASSIGNED_STAFF')).toBe(false);
  });

  it('prevents staff from closing or rejecting an issue', () => {
    expect(canTransitionIssue(IssueStatus.RESOLVED, IssueStatus.CLOSED, 'ASSIGNED_STAFF')).toBe(false);
    expect(canTransitionIssue(IssueStatus.PENDING, IssueStatus.REJECTED, 'ASSIGNED_STAFF')).toBe(false);
  });
});
