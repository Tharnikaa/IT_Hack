import { UserRole } from '@prisma/client';
import { validateBookingRules } from '../src/services/booking.service';
import { campusTodayPlusDays } from '../src/utils/time';

describe('Booking Validation Rules (M4)', () => {
  const tomorrow = campusTodayPlusDays(1);

  it('accepts valid 15-min grid booking within operating hours', () => {
    expect(() =>
      validateBookingRules({
        bookingDate: tomorrow,
        startTime: '10:00',
        endTime: '11:30',
        userRole: UserRole.FACULTY,
        expectedAttendees: 40,
        seatingCapacity: 60,
      })
    ).not.toThrow();
  });

  it('rejects off-grid times, over-capacity, and outside operating hours', () => {
    expect(() =>
      validateBookingRules({
        bookingDate: tomorrow,
        startTime: '10:05',
        endTime: '11:00',
        userRole: UserRole.FACULTY,
      })
    ).toThrow(/grid/i);

    expect(() =>
      validateBookingRules({
        bookingDate: tomorrow,
        startTime: '10:00',
        endTime: '11:00',
        userRole: UserRole.FACULTY,
        expectedAttendees: 80,
        seatingCapacity: 60,
      })
    ).toThrow(/capacity/i);

    expect(() =>
      validateBookingRules({
        bookingDate: tomorrow,
        startTime: '06:00',
        endTime: '07:30',
        userRole: UserRole.FACULTY,
      })
    ).toThrow(/operating hours/i);
  });
});
