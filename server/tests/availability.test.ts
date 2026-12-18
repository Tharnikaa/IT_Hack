import { ClassroomStatus } from '@prisma/client';
import {
  computeRoomAvailability,
  findFreeSlots,
  nearestSlots,
} from '../src/services/availability.service';
import { hhmmToPgTime } from '../src/utils/time';

describe('Availability Computation (M3)', () => {
  // 2026-12-18 10:00 Asia/Kolkata -> 04:30 UTC
  const nowAt1000IST = new Date('2026-12-18T04:30:00.000Z');

  it('always returns UNDER_MAINTENANCE when classroom status is UNDER_MAINTENANCE', () => {
    const res = computeRoomAvailability(
      ClassroomStatus.UNDER_MAINTENANCE,
      [{ id: '1', title: 'Lecture', startTime: hhmmToPgTime('10:00'), endTime: hhmmToPgTime('11:00') }],
      { now: nowAt1000IST }
    );
    expect(res.computedStatus).toBe('UNDER_MAINTENANCE');
  });

  it('returns OCCUPIED in live mode when current time falls in [start, end)', () => {
    const res = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS301', startTime: hhmmToPgTime('09:30'), endTime: hhmmToPgTime('10:30') }],
      { now: nowAt1000IST }
    );
    expect(res.computedStatus).toBe('OCCUPIED');
    expect(res.activeBooking?.title).toBe('CS301');
  });

  it('returns AVAILABLE at exact end time (half-open [start, end))', () => {
    const res = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS301', startTime: hhmmToPgTime('09:00'), endTime: hhmmToPgTime('10:00') }],
      { now: nowAt1000IST, lookaheadMinutes: 60 }
    );
    expect(res.computedStatus).toBe('AVAILABLE');
  });

  it('returns RESERVED in live mode when next booking is within lookahead window', () => {
    const res = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS302', startTime: hhmmToPgTime('10:45'), endTime: hhmmToPgTime('11:45') }],
      { now: nowAt1000IST, lookaheadMinutes: 60 }
    );
    expect(res.computedStatus).toBe('RESERVED');
    expect(res.nextBooking?.startTime).toBe('10:45');
  });

  it('returns AVAILABLE in live mode when next booking is outside lookahead window', () => {
    const res = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS303', startTime: hhmmToPgTime('14:00'), endTime: hhmmToPgTime('15:00') }],
      { now: nowAt1000IST, lookaheadMinutes: 60 }
    );
    expect(res.computedStatus).toBe('AVAILABLE');
    expect(res.nextBooking?.startTime).toBe('14:00');
  });

  it('never returns OCCUPIED in slot-preview mode (only RESERVED or AVAILABLE)', () => {
    const resReserved = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS301', startTime: hhmmToPgTime('10:00'), endTime: hhmmToPgTime('11:00') }],
      { slot: { startTime: '10:30', endTime: '11:30' } }
    );
    expect(resReserved.computedStatus).toBe('RESERVED');

    // Back-to-back slot [11:00, 12:00) is AVAILABLE
    const resAvailable = computeRoomAvailability(
      ClassroomStatus.ACTIVE,
      [{ id: '1', title: 'CS301', startTime: hhmmToPgTime('10:00'), endTime: hhmmToPgTime('11:00') }],
      { slot: { startTime: '11:00', endTime: '12:00' } }
    );
    expect(resAvailable.computedStatus).toBe('AVAILABLE');
  });

  it('computes free slots clipped to operating hours and snapped to 15-min grid', () => {
    const gaps = findFreeSlots(
      [
        { start: 9 * 60, end: 10 * 60 + 20 }, // 09:00 - 10:20 -> snaps up to 10:30
        { start: 10 * 60 + 40, end: 12 * 60 }, // gap 10:30-10:30 (<30 min) dropped
      ],
      7 * 60,
      21 * 60,
      30
    );
    expect(gaps).toEqual([
      { start: 7 * 60, end: 9 * 60 },
      { start: 12 * 60, end: 21 * 60 },
    ]);

    const nearest = nearestSlots(gaps, 11 * 60, 60, 2);
    expect(nearest).toEqual([
      { start: 12 * 60, end: 13 * 60 },
      { start: 8 * 60, end: 9 * 60 },
    ]);
  });
});
