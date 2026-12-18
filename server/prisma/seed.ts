import bcrypt from 'bcryptjs';
import { PrismaClient, IssueCategory, IssuePriority, IssueStatus, RoomType, UserRole } from '@prisma/client';
import { getCampusNow, dateStrToPgDate, hhmmToPgTime } from '../src/utils/time';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding Campus360 database...');

  const passwordHash = await bcrypt.hash('Campus@123', 12);

  // 1. Users across all 4 roles
  const admin = await prisma.user.upsert({
    where: { email: 'admin@campus360.edu' },
    update: {},
    create: {
      fullName: 'Dr. Ramesh Menon',
      email: 'admin@campus360.edu',
      passwordHash,
      role: UserRole.ADMIN,
      department: 'Administration',
      phone: '+91-9876500001',
    },
  });

  const faculty1 = await prisma.user.upsert({
    where: { email: 'faculty@campus360.edu' },
    update: {},
    create: {
      fullName: 'Prof. Ananya Sharma',
      email: 'faculty@campus360.edu',
      passwordHash,
      role: UserRole.FACULTY,
      department: 'CSE',
      phone: '+91-9876500002',
    },
  });

  const faculty2 = await prisma.user.upsert({
    where: { email: 'faculty2@campus360.edu' },
    update: {},
    create: {
      fullName: 'Prof. Vikram Rao',
      email: 'faculty2@campus360.edu',
      passwordHash,
      role: UserRole.FACULTY,
      department: 'ECE',
      phone: '+91-9876500003',
    },
  });

  const staffUser1 = await prisma.user.upsert({
    where: { email: 'staff@campus360.edu' },
    update: {},
    create: {
      fullName: 'Karthik Electricals',
      email: 'staff@campus360.edu',
      passwordHash,
      role: UserRole.MAINTENANCE_STAFF,
      department: 'Campus Facilities',
      phone: '+91-9876500004',
    },
  });

  const staffUser2 = await prisma.user.upsert({
    where: { email: 'staff.av@campus360.edu' },
    update: {},
    create: {
      fullName: 'Suresh AV & IT Support',
      email: 'staff.av@campus360.edu',
      passwordHash,
      role: UserRole.MAINTENANCE_STAFF,
      department: 'Campus IT & AV',
      phone: '+91-9876500005',
    },
  });

  const staffRajeshwari = await prisma.user.upsert({
    where: { email: 'rajeshwari.m@mitindia.edu' },
    update: { username: 'staff.rajeshwari' },
    create: {
      fullName: 'Rajeshwari Devi',
      username: 'staff.rajeshwari',
      email: 'rajeshwari.m@mitindia.edu',
      passwordHash,
      role: UserRole.MAINTENANCE_STAFF,
      department: 'Electrical & AV Systems',
      phone: '+91-9840033003',
    },
  });

  const staffSenthil = await prisma.user.upsert({
    where: { email: 'senthil.k@mitindia.edu' },
    update: { username: 'staff.senthil' },
    create: {
      fullName: 'Senthil Kumar',
      username: 'staff.senthil',
      email: 'senthil.k@mitindia.edu',
      passwordHash,
      role: UserRole.MAINTENANCE_STAFF,
      department: 'HVAC & Plumbing',
      phone: '+91-9840033008',
    },
  });

  const staffMurugan = await prisma.user.upsert({
    where: { email: 'murugan.n@mitindia.edu' },
    update: { username: 'staff.murugan' },
    create: {
      fullName: 'Murugan Nathan',
      username: 'staff.murugan',
      email: 'murugan.n@mitindia.edu',
      passwordHash,
      role: UserRole.MAINTENANCE_STAFF,
      department: 'Carpentry & General',
      phone: '+91-9840033012',
    },
  });

  const student = await prisma.user.upsert({
    where: { email: 'student@campus360.edu' },
    update: { regNumber: '2023500001', departmentCode: 'IT' },
    create: {
      fullName: 'Aarav Patel',
      regNumber: '2023500001',
      email: 'student@campus360.edu',
      passwordHash,
      role: UserRole.STUDENT,
      department: 'Information Technology',
      departmentCode: 'IT',
      phone: '+91-9876500006',
    },
  });

  // MIT Campus Users: DEAN, 9 HODs, Faculty, and Students
  await prisma.user.upsert({
    where: { email: 'dean@mitindia.edu' },
    update: { username: 'dean.jayashree', role: UserRole.DEAN },
    create: {
      fullName: 'Dr. Jayashree',
      username: 'dean.jayashree',
      email: 'dean@mitindia.edu',
      passwordHash,
      role: UserRole.DEAN,
      department: 'MIT Campus Administration',
      phone: '+91 44 2251 6001',
    },
  });

  const mitDepts = [
    { code: 'AE', name: 'Aeronautical Engineering', hodName: 'Dr. C. Senthilkumar', hodUsername: 'hod.ae' },
    { code: 'AM', name: 'Automobile Engineering', hodName: 'Dr. K. Annamalai', hodUsername: 'hod.am' },
    { code: 'EE', name: 'Electronics Engineering', hodName: 'Dr. P.T.V. Bhuvaneswari', hodUsername: 'hod.ee' },
    { code: 'IE', name: 'Instrumentation Engineering', hodName: 'Dr. D. Manamalli', hodUsername: 'hod.ie' },
    { code: 'PT', name: 'Production Technology', hodName: 'Dr. J. Jancirani', hodUsername: 'hod.pt' },
    { code: 'RPT', name: 'Rubber and Plastics Technology', hodName: 'Dr. L.S. Jayakumari', hodUsername: 'hod.rpt' },
    { code: 'IT', name: 'Information Technology', hodName: 'Dr. Radha Senthilkumar', hodUsername: 'hod.it' },
    { code: 'CT', name: 'Computer Technology', hodName: 'Dr. Ponsy R K Sathia Bhama', hodUsername: 'hod.ct' },
    { code: 'DASH', name: 'Applied Science and Humanities', hodName: 'Dr. J. Baskar Babujee', hodUsername: 'hod.dash' },
  ];

  for (const dept of mitDepts) {
    await prisma.user.upsert({
      where: { email: `${dept.hodUsername}@mitindia.edu` },
      update: { username: dept.hodUsername, role: UserRole.HOD, department: dept.name, departmentCode: dept.code },
      create: {
        fullName: dept.hodName,
        username: dept.hodUsername,
        email: `${dept.hodUsername}@mitindia.edu`,
        passwordHash,
        role: UserRole.HOD,
        department: dept.name,
        departmentCode: dept.code,
        phone: '+91 44 2251 6000',
      },
    });
  }

  await prisma.user.upsert({
    where: { email: 'meera.it@mitindia.edu' },
    update: { username: 'meera.it', departmentCode: 'IT' },
    create: {
      fullName: 'Prof. Meera Ramanathan',
      username: 'meera.it',
      email: 'meera.it@mitindia.edu',
      passwordHash,
      role: UserRole.FACULTY,
      department: 'Information Technology',
      departmentCode: 'IT',
      phone: '+91 98400 22002',
    },
  });

  await prisma.user.upsert({
    where: { email: 'karthik.ct@mitindia.edu' },
    update: { username: 'karthik.ct', departmentCode: 'CT' },
    create: {
      fullName: 'Dr. Karthik Subramanian',
      username: 'karthik.ct',
      email: 'karthik.ct@mitindia.edu',
      passwordHash,
      role: UserRole.FACULTY,
      department: 'Computer Technology',
      departmentCode: 'CT',
      phone: '+91 98400 22009',
    },
  });

  const demoStudents = [
    {
      fullName: 'Jeyram S.',
      regNumber: '2023506001',
      email: '2023506001@mitindia.edu',
      department: 'Information Technology',
      departmentCode: 'IT',
    },
    {
      fullName: 'Ananya Venkatesh',
      regNumber: '2023505014',
      email: '2023505014@mitindia.edu',
      department: 'Computer Technology',
      departmentCode: 'CT',
    },
    {
      fullName: 'Pranav Krishnan',
      regNumber: '2023501008',
      email: '2023501008@mitindia.edu',
      department: 'Aeronautical Engineering',
      departmentCode: 'AE',
    },
  ];

  for (const s of demoStudents) {
    await prisma.user.upsert({
      where: { email: s.email },
      update: {
        fullName: s.fullName,
        regNumber: s.regNumber,
        department: s.department,
        departmentCode: s.departmentCode,
      },
      create: {
        fullName: s.fullName,
        regNumber: s.regNumber,
        email: s.email,
        passwordHash,
        role: UserRole.STUDENT,
        department: s.department,
        departmentCode: s.departmentCode,
      },
    });
  }

  const staff1 = await prisma.maintenanceStaff.upsert({
    where: { userId: staffUser1.id },
    update: {
      specializations: [IssueCategory.ELECTRICAL],
    },
    create: {
      userId: staffUser1.id,
      specializations: [IssueCategory.ELECTRICAL],
      isAvailable: true,
      maxActiveTasks: 5,
    },
  });

  await prisma.maintenanceStaff.upsert({
    where: { userId: staffUser2.id },
    update: {
      specializations: [
        IssueCategory.PROJECTOR_SMART_BOARD,
        IssueCategory.INTERNET_NETWORK,
      ],
    },
    create: {
      userId: staffUser2.id,
      specializations: [
        IssueCategory.PROJECTOR_SMART_BOARD,
        IssueCategory.INTERNET_NETWORK,
      ],
      isAvailable: true,
      maxActiveTasks: 5,
    },
  });

  await prisma.maintenanceStaff.upsert({
    where: { userId: staffRajeshwari.id },
    update: {},
    create: {
      userId: staffRajeshwari.id,
      specializations: [
        IssueCategory.ELECTRICAL,
        IssueCategory.PROJECTOR_SMART_BOARD,
        IssueCategory.INTERNET_NETWORK,
      ],
      isAvailable: true,
      maxActiveTasks: 5,
    },
  });

  await prisma.maintenanceStaff.upsert({
    where: { userId: staffSenthil.id },
    update: {},
    create: {
      userId: staffSenthil.id,
      specializations: [IssueCategory.AIR_CONDITIONING, IssueCategory.PLUMBING],
      isAvailable: true,
      maxActiveTasks: 5,
    },
  });

  await prisma.maintenanceStaff.upsert({
    where: { userId: staffMurugan.id },
    update: {},
    create: {
      userId: staffMurugan.id,
      specializations: [
        IssueCategory.FURNITURE_DEFECT,
        IssueCategory.FURNITURE_SHORTAGE,
        IssueCategory.CLEANING,
        IssueCategory.OTHER,
      ],
      isAvailable: true,
      maxActiveTasks: 5,
    },
  });

  // 2. Facilities lookup
  const facilityNames = [
    { name: 'Projector', icon: 'projector' },
    { name: 'Smart Board', icon: 'monitor' },
    { name: 'AC', icon: 'wind' },
    { name: 'WiFi', icon: 'wifi' },
    { name: 'Computers', icon: 'laptop' },
    { name: 'Whiteboard', icon: 'square' },
    { name: 'Black Board', icon: 'square' },
    { name: 'Audio System', icon: 'volume-2' },
  ];

  const facilities: Record<string, string> = {};
  for (const f of facilityNames) {
    const rec = await prisma.facility.upsert({
      where: { name: f.name },
      update: { icon: f.icon },
      create: f,
    });
    facilities[f.name] = rec.id;
  }

  // 3. Buildings & Floors
  let alhc = await prisma.building.findFirst({ where: { code: 'ALHC', deletedAt: null } });
  if (!alhc) {
    alhc = await prisma.building.create({
      data: {
        name: 'Abdul Kalam Lecture Complex',
        code: 'ALHC',
        blockName: 'MIT Main Academic Zone',
        description: '4-floor lecture hall complex with 28 smart classrooms (80 seats each).',
      },
    });
  } else {
    alhc = await prisma.building.update({
      where: { id: alhc.id },
      data: {
        name: 'Abdul Kalam Lecture Complex',
        blockName: 'MIT Main Academic Zone',
        description: '4-floor lecture hall complex with 28 smart classrooms (80 seats each).',
      },
    });
  }

  let deptBuilding = await prisma.building.findFirst({ where: { code: 'DEPT', deletedAt: null } });
  if (!deptBuilding) {
    deptBuilding = await prisma.building.create({
      data: {
        name: 'MIT Department Classrooms',
        code: 'DEPT',
        blockName: 'Departmental Wings',
        description: 'Dedicated departmental classrooms (3 classrooms per MIT department).',
      },
    });
  }

  let ab5 = await prisma.building.findFirst({ where: { code: 'AB5', deletedAt: null } });
  if (!ab5) {
    ab5 = await prisma.building.create({
      data: {
        name: 'Academic Block 5',
        code: 'AB5',
        blockName: 'Engineering Wing',
        description: 'Departmental labs, seminar halls, and tutorial rooms.',
      },
    });
  }

  const ensureFloor = async (buildingId: string, floorNumber: number, floorName: string) => {
    const existing = await prisma.floor.findFirst({
      where: { buildingId, floorNumber, deletedAt: null },
    });
    if (existing) return existing;
    return prisma.floor.create({
      data: {
        buildingId,
        floorNumber,
        floorName,
        layoutWidth: 1000,
        layoutHeight: 600,
        layoutJson: {
          corridors: [{ x: 40, y: 260, w: 920, h: 60 }],
          stairs: [{ x: 40, y: 40, w: 60, h: 80 }],
          elevators: [{ x: 900, y: 40, w: 60, h: 80 }],
          washrooms: [{ x: 40, y: 480, w: 80, h: 80 }],
        },
      },
    });
  };

  const alhcG = await ensureFloor(alhc.id, 0, 'Ground Floor');
  const alhc1 = await ensureFloor(alhc.id, 1, 'First Floor');
  const alhc2 = await ensureFloor(alhc.id, 2, 'Second Floor');
  const alhc3 = await ensureFloor(alhc.id, 3, 'Third Floor');
  const deptFloor = await ensureFloor(deptBuilding.id, 1, 'Department Wing');
  const ab5G = await ensureFloor(ab5.id, 0, 'Ground Floor');
  const ab51 = await ensureFloor(ab5.id, 1, '1st Floor');

  // 4. Classrooms: 28 ALHC shared rooms + 27 MIT department rooms + 5 AB5 rooms
  interface SeedRoomDef {
    code: string;
    num: string;
    floorId: string;
    cap: number;
    type: RoomType;
    x: number;
    y: number;
    w: number;
    h: number;
    facs: string[];
    isSharedComplex?: boolean;
    departmentCode?: string;
  }

  const alhcFloorMap: Record<number, string> = {
    0: alhcG.id,
    1: alhc1.id,
    2: alhc2.id,
    3: alhc3.id,
  };

  const alhcLayoutCoords = [
    { x: 80, y: 64, w: 240, h: 145 },
    { x: 360, y: 64, w: 240, h: 145 },
    { x: 640, y: 64, w: 240, h: 145 },
    { x: 80, y: 235, w: 175, h: 130 },
    { x: 705, y: 235, w: 175, h: 130 },
    { x: 160, y: 392, w: 260, h: 145 },
    { x: 540, y: 392, w: 260, h: 145 },
  ];

  const alhcRooms: SeedRoomDef[] = [0, 1, 2, 3].flatMap((floorNum) =>
    [1, 2, 3, 4, 5, 6, 7].map((idx) => {
      const num = `${floorNum}0${idx}`;
      const code = `ALHC-${num}`;
      const coords = alhcLayoutCoords[idx - 1];
      return {
        code,
        num,
        floorId: alhcFloorMap[floorNum],
        cap: 80,
        type: RoomType.LECTURE_HALL,
        x: coords.x,
        y: coords.y,
        w: coords.w,
        h: coords.h,
        facs: ['Smart Board', 'Black Board'],
        isSharedComplex: true,
      };
    })
  );

  const deptRooms: SeedRoomDef[] = mitDepts.flatMap((dept) =>
    [1, 2, 3].map((idx) => {
      const num = `10${idx}`;
      const code = `${dept.code}-${num}`;
      return {
        code,
        num,
        floorId: deptFloor.id,
        cap: 60,
        type: idx === 3 ? RoomType.SEMINAR_ROOM : RoomType.LECTURE_HALL,
        x: 80 + (idx - 1) * 280,
        y: 80,
        w: 240,
        h: 150,
        facs: ['Smart Board', 'AC', 'WiFi'],
        isSharedComplex: false,
        departmentCode: dept.code,
      };
    })
  );

  const ab5Rooms: SeedRoomDef[] = [
    { code: 'AB5-001', num: '001', floorId: ab5G.id, cap: 60, type: RoomType.LAB, x: 140, y: 40, w: 200, h: 180, facs: ['Projector', 'Computers', 'AC', 'WiFi'] },
    { code: 'AB5-002', num: '002', floorId: ab5G.id, cap: 60, type: RoomType.LAB, x: 370, y: 40, w: 200, h: 180, facs: ['Computers', 'AC', 'WiFi', 'Whiteboard'] },
    { code: 'AB5-003', num: '003', floorId: ab5G.id, cap: 35, type: RoomType.SEMINAR_ROOM, x: 600, y: 40, w: 160, h: 180, facs: ['Projector', 'WiFi', 'Whiteboard'] },
    { code: 'AB5-101', num: '101', floorId: ab51.id, cap: 75, type: RoomType.LECTURE_HALL, x: 140, y: 40, w: 200, h: 180, facs: ['Projector', 'Smart Board', 'AC', 'WiFi'] },
    { code: 'AB5-102', num: '102', floorId: ab51.id, cap: 45, type: RoomType.LAB, x: 370, y: 40, w: 180, h: 180, facs: ['Computers', 'AC', 'WiFi'] },
  ];

  const roomDefs: SeedRoomDef[] = [...alhcRooms, ...deptRooms, ...ab5Rooms];

  const classrooms: Record<string, { id: string; floorId: string }> = {};
  for (const r of roomDefs) {
    let room = await prisma.classroom.findFirst({ where: { roomCode: r.code, deletedAt: null } });
    if (!room) {
      room = await prisma.classroom.create({
        data: {
          roomCode: r.code,
          roomNumber: r.num,
          floorId: r.floorId,
          departmentCode: r.departmentCode ?? null,
          isSharedComplex: r.isSharedComplex ?? false,
          seatingCapacity: r.cap,
          roomType: r.type,
          mapX: r.x,
          mapY: r.y,
          mapWidth: r.w,
          mapHeight: r.h,
        },
      });
      for (const fName of r.facs) {
        await prisma.classroomFacility.create({
          data: {
            classroomId: room.id,
            facilityId: facilities[fName],
            quantity: fName === 'Computers' ? r.cap : 1,
            isOperational: true,
          },
        });
      }
    } else {
      room = await prisma.classroom.update({
        where: { id: room.id },
        data: {
          floorId: r.floorId,
          departmentCode: r.departmentCode ?? null,
          isSharedComplex: r.isSharedComplex ?? false,
          seatingCapacity: r.cap,
          roomType: r.type,
          mapX: r.x,
          mapY: r.y,
          mapWidth: r.w,
          mapHeight: r.h,
        },
      });
      await prisma.classroomFacility.deleteMany({ where: { classroomId: room.id } });
      for (const fName of r.facs) {
        await prisma.classroomFacility.create({
          data: {
            classroomId: room.id,
            facilityId: facilities[fName],
            quantity: fName === 'Computers' ? r.cap : 1,
            isOperational: true,
          },
        });
      }
    }
    classrooms[r.code] = { id: room.id, floorId: room.floorId };
  }

  // 5. Sample Bookings for today
  const campusNow = getCampusNow();
  const todayDate = dateStrToPgDate(campusNow.dateStr);

  const existingBookings = await prisma.booking.count();
  if (existingBookings === 0) {
    await prisma.booking.createMany({
      data: [
        {
          classroomId: classrooms['ALHC-001'].id,
          userId: faculty1.id,
          title: 'CS301 Operating Systems',
          purpose: 'Core CS Lecture',
          expectedAttendees: 95,
          bookingDate: todayDate,
          startTime: hhmmToPgTime('09:00'),
          endTime: hhmmToPgTime('10:30'),
          status: 'CONFIRMED',
        },
        {
          classroomId: classrooms['ALHC-002'].id,
          userId: faculty2.id,
          title: 'EC204 Digital Electronics',
          purpose: 'Departmental Lecture',
          expectedAttendees: 65,
          bookingDate: todayDate,
          startTime: hhmmToPgTime('14:00'),
          endTime: hhmmToPgTime('15:30'),
          status: 'CONFIRMED',
        },
        {
          classroomId: classrooms['AB5-001'].id,
          userId: student.id,
          title: 'Coding Club Workshop',
          purpose: 'Student Technical Session',
          expectedAttendees: 40,
          bookingDate: todayDate,
          startTime: hhmmToPgTime('17:00'),
          endTime: hhmmToPgTime('18:30'),
          status: 'PENDING_APPROVAL',
        },
      ],
    });
  }

  // 6. Sample Maintenance Issues
  const existingIssues = await prisma.maintenanceIssue.count();
  if (existingIssues === 0) {
    const year = campusNow.year;
    await prisma.complaintCounter.upsert({
      where: { year },
      update: { lastValue: 2 },
      create: { year, lastValue: 2 },
    });

    const issue1 = await prisma.maintenanceIssue.create({
      data: {
        complaintId: `CMP-${year}-0001`,
        reportedBy: faculty1.id,
        buildingId: alhc.id,
        floorId: alhcG.id,
        classroomId: classrooms['ALHC-002'].id,
        locationType: 'CLASSROOM',
        category: IssueCategory.PROJECTOR_SMART_BOARD,
        aiPredictedCategory: IssueCategory.PROJECTOR_SMART_BOARD,
        aiConfidence: 0.94,
        aiSummary: 'Projector lamp flickering and HDMI signal dropping intermittently.',
        priority: IssuePriority.MEDIUM,
        status: IssueStatus.ASSIGNED,
        description: 'Projector in ALHC-002 keeps flickering and loses HDMI input every 5 minutes.',
      },
    });

    await prisma.issueStatusHistory.createMany({
      data: [
        {
          issueId: issue1.id,
          fromStatus: null,
          toStatus: IssueStatus.PENDING,
          changedBy: faculty1.id,
          note: 'Issue reported by faculty',
        },
        {
          issueId: issue1.id,
          fromStatus: IssueStatus.PENDING,
          toStatus: IssueStatus.ASSIGNED,
          changedBy: admin.id,
          note: 'Assigned to maintenance team',
        },
      ],
    });

    await prisma.staffAssignment.create({
      data: {
        issueId: issue1.id,
        staffId: staff1.id,
        assignedBy: admin.id,
        deadline: new Date(Date.now() + 72 * 3600 * 1000),
      },
    });

    const issue2 = await prisma.maintenanceIssue.create({
      data: {
        complaintId: `CMP-${year}-0002`,
        reportedBy: student.id,
        buildingId: ab5.id,
        floorId: ab5G.id,
        locationType: 'CORRIDOR',
        locationDescription: 'Ground floor corridor near water cooler',
        category: IssueCategory.ELECTRICAL,
        priority: IssuePriority.HIGH,
        isSafetyHazard: true,
        status: IssueStatus.PENDING,
        description: 'Exposed switchboard cover near the ground floor corridor water cooler.',
      },
    });

    await prisma.issueStatusHistory.create({
      data: {
        issueId: issue2.id,
        fromStatus: null,
        toStatus: IssueStatus.PENDING,
        changedBy: student.id,
        note: 'Safety hazard reported',
      },
    });
  }

  console.log('Seed completed successfully!');
  console.log('Demo accounts (password: Campus@123):');
  console.log('  Admin:   admin@campus360.edu');
  console.log('  Faculty: faculty@campus360.edu');
  console.log('  Staff:   staff@campus360.edu');
  console.log('  Student: student@campus360.edu');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
