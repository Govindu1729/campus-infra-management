import { PrismaClient, EventType, Visibility } from '@prisma/client'

const prisma = new PrismaClient()

const NOW = new Date()

function daysFromNow(days: number, hours: number = 9, minutes: number = 0): Date {
  const d = new Date(NOW)
  d.setDate(d.getDate() + days)
  d.setHours(hours, minutes, 0, 0)
  return d
}

function hoursFromNow(hours: number): Date {
  return new Date(NOW.getTime() + hours * 3600000)
}

// Comprehensive filler events showcasing reminder-first functionality
const fillerEvents = [
  // === ACADEMIC AFFAIRS ===
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Mid-Semester Exam Schedule Release',
    description: 'Final examination timetable to be published on student portal. All HoDs must verify their department schedules.',
    startTime: daysFromNow(5, 10),
    endTime: daysFromNow(5, 11),
    eventType: 'DEADLINE',
    visibility: 'PUBLIC',
    metadata: { location: 'Senate Hall', priority: 'HIGH', department: 'Academic Affairs Office' },
  },
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Course Registration Deadline',
    description: 'Last date for students to add/drop courses for the current semester. System locks at 11:59 PM.',
    startTime: daysFromNow(3, 23, 59),
    endTime: daysFromNow(3, 23, 59),
    isAllDay: true,
    eventType: 'DEADLINE',
    visibility: 'PUBLIC',
    metadata: { priority: 'URGENT', affectedStudents: 1200 },
  },
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Faculty Development Workshop',
    description: 'Training on new learning management system features and online assessment tools.',
    startTime: daysFromNow(7, 14),
    endTime: daysFromNow(7, 17),
    eventType: 'MEETING',
    visibility: 'MODULE_ONLY',
    metadata: { location: 'Training Lab AB-204', facilitator: 'Dr. Meera Krishnan', capacity: 40 },
  },
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Curriculum Review Committee',
    description: 'Quarterly review of syllabus updates across all departments. Action items from last meeting to be tracked.',
    startTime: daysFromNow(10, 11),
    endTime: daysFromNow(10, 13),
    eventType: 'MEETING',
    visibility: 'MODULE_ONLY',
    metadata: { location: 'Committee Room 1', attendees: ['HoDs', 'Academic Dean'] },
  },

  // === STUDENT WELFARE ===
  {
    sourceModule: 'STUDENT_WELFARE',
    title: 'Scholarship Application Deadline',
    description: 'Last date for merit-cum-means scholarship applications. Incomplete forms will be auto-rejected.',
    startTime: daysFromNow(2, 17),
    endTime: daysFromNow(2, 17),
    isAllDay: true,
    eventType: 'DEADLINE',
    visibility: 'PUBLIC',
    metadata: { priority: 'URGENT', applicants: 450 },
  },
  {
    sourceModule: 'STUDENT_WELFARE',
    title: 'Mental Health Awareness Week',
    description: 'Series of workshops, counseling sessions, and peer support activities.',
    startTime: daysFromNow(14, 9),
    endTime: daysFromNow(18, 18),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Student Activity Center', coordinators: ['Counseling Cell', 'Student Gymkhana'] },
  },
  {
    sourceModule: 'STUDENT_WELFARE',
    title: 'Hostel Allocation Results',
    description: 'Room allotment for incoming PG students to be published. Grievance window: 48 hours.',
    startTime: daysFromNow(8, 12),
    endTime: daysFromNow(8, 12),
    eventType: 'DEADLINE',
    visibility: 'PUBLIC',
    metadata: { priority: 'HIGH', students: 320 },
  },
  {
    sourceModule: 'STUDENT_WELFARE',
    title: 'Sports Day Preparations',
    description: 'Venue setup, equipment check, and volunteer briefing.',
    startTime: daysFromNow(20, 15),
    endTime: daysFromNow(20, 18),
    eventType: 'TASK',
    visibility: 'MODULE_ONLY',
    metadata: { location: 'Sports Complex', volunteers: 25 },
  },

  // === INFRASTRUCTURE ===
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'Library HVAC Maintenance',
    description: 'Scheduled preventive maintenance of central air conditioning. Library to remain closed.',
    startTime: daysFromNow(4, 8),
    endTime: daysFromNow(4, 18),
    eventType: 'TASK',
    visibility: 'PUBLIC',
    metadata: { location: 'Central Library', contractor: 'IWD', downtime: '10 hours' },
  },
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'New Hostel Block Inauguration',
    description: 'Director to inaugurate the 500-bed PG hostel. Security clearance required for all attendees.',
    startTime: daysFromNow(15, 10),
    endTime: daysFromNow(15, 12),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Hostel Block H-7', VIP: true },
  },
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'Campus Road Resurfacing',
    description: 'Phase 2 of road repair between Academic Block and Mess. Traffic diversion in place.',
    startTime: daysFromNow(6, 7),
    endTime: daysFromNow(12, 19),
    eventType: 'TASK',
    visibility: 'PUBLIC',
    metadata: { location: 'Main Road', contractor: 'PWD' },
  },
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'Solar Panel Installation Review',
    description: 'Quarterly performance review of 500kW rooftop solar array. Energy savings report due.',
    startTime: daysFromNow(18, 14),
    endTime: daysFromNow(18, 16),
    eventType: 'MEETING',
    visibility: 'MODULE_ONLY',
    metadata: { location: 'Admin Block Conference Room', report: 'Q3 Energy Audit' },
  },

  // === RESEARCH ADVANCEMENT ===
  {
    sourceModule: 'RESEARCH_ADVANCEMENT',
    title: 'Patent Filing Deadline',
    description: 'Last date for faculty to submit invention disclosures for Q4 patent applications.',
    startTime: daysFromNow(9, 17),
    endTime: daysFromNow(9, 17),
    isAllDay: true,
    eventType: 'DEADLINE',
    visibility: 'MODULE_ONLY',
    metadata: { priority: 'HIGH', submissions: 12 },
  },
  {
    sourceModule: 'RESEARCH_ADVANCEMENT',
    title: 'Industry Connect Summit',
    description: 'Annual industry-academia meet. MoU signings and collaborative research proposals.',
    startTime: daysFromNow(22, 9),
    endTime: daysFromNow(22, 18),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Auditorium', companies: 45, expectedMoUs: 8 },
  },
  {
    sourceModule: 'RESEARCH_ADVANCEMENT',
    title: 'Research Grant Proposal Submission',
    description: 'DST-SERB grant applications to be finalized and submitted via portal.',
    startTime: daysFromNow(11, 12),
    endTime: daysFromNow(11, 12),
    eventType: 'DEADLINE',
    visibility: 'MODULE_ONLY',
    metadata: { priority: 'URGENT', PIs: 6, amount: '2.5 Cr' },
  },
  {
    sourceModule: 'RESEARCH_ADVANCEMENT',
    title: 'PhD Defense: Computational Materials',
    description: 'Public defense of thesis on machine learning for crystal structure prediction.',
    startTime: daysFromNow(13, 15),
    endTime: daysFromNow(13, 17),
    eventType: 'MEETING',
    visibility: 'PUBLIC',
    metadata: { location: 'Seminar Hall 2', candidate: 'Ravi Kumar', examiners: 3 },
  },

  // === FACULTY AFFAIRS ===
  {
    sourceModule: 'FACULTY_AFFAIRS',
    title: 'Annual Performance Appraisal',
    description: 'Deadline for all faculty to submit self-appraisal forms for the academic year.',
    startTime: daysFromNow(16, 23, 59),
    endTime: daysFromNow(16, 23, 59),
    isAllDay: true,
    eventType: 'DEADLINE',
    visibility: 'MODULE_ONLY',
    metadata: { priority: 'HIGH', faculty: 180 },
  },
  {
    sourceModule: 'FACULTY_AFFAIRS',
    title: 'New Faculty Orientation',
    description: 'Welcome session for 12 newly recruited assistant professors. Campus tour included.',
    startTime: daysFromNow(1, 10),
    endTime: daysFromNow(1, 16),
    eventType: 'MEETING',
    visibility: 'MODULE_ONLY',
    metadata: { location: 'Training Room', newJoiners: 12 },
  },
  {
    sourceModule: 'FACULTY_AFFAIRS',
    title: 'Promotion Committee Meeting',
    description: 'Review of faculty promotion applications under CAS (Career Advancement Scheme).',
    startTime: daysFromNow(19, 14),
    endTime: daysFromNow(19, 17),
    eventType: 'MEETING',
    visibility: 'ADMIN_ONLY',
    metadata: { location: 'Director\'s Conference Room', applicants: 8 },
  },

  // === INSTITUTE EVENTS ===
  {
    sourceModule: 'INSTITUTE_EVENTS',
    title: 'Convocation Ceremony',
    description: 'Annual degree convocation. Chief Guest: Dr. K. Radhakrishnan (Former ISRO Chairman).',
    startTime: daysFromNow(30, 9),
    endTime: daysFromNow(30, 14),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Amphitheatre', graduates: 850, VIP: true },
  },
  {
    sourceModule: 'INSTITUTE_EVENTS',
    title: 'Foundation Day Celebrations',
    description: '16th Foundation Day with cultural performances and awards ceremony.',
    startTime: daysFromNow(25, 17),
    endTime: daysFromNow(25, 21),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Open Air Theatre', attendees: 2000 },
  },
  {
    sourceModule: 'INSTITUTE_EVENTS',
    title: 'Alumni Homecoming Weekend',
    description: 'Batch reunions, campus tours, and networking dinner.',
    startTime: daysFromNow(28, 10),
    endTime: daysFromNow(29, 22),
    eventType: 'MILESTONE',
    visibility: 'PUBLIC',
    metadata: { location: 'Multiple Venues', batches: 8 },
  },

  // === IMMEDIATE REMINDERS (for demo) ===
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Grade Submission Deadline (TODAY)',
    description: 'All faculty must submit final grades by 5 PM. System access will be revoked after deadline.',
    startTime: hoursFromNow(2),
    endTime: hoursFromNow(3),
    eventType: 'DEADLINE',
    visibility: 'PUBLIC',
    metadata: { priority: 'URGENT', faculty: 180, students: 2500 },
  },
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'Power Outage: Block C Maintenance',
    description: 'Scheduled 2-hour power cut for electrical panel upgrade. Save all work.',
    startTime: hoursFromNow(4),
    endTime: hoursFromNow(6),
    eventType: 'TASK',
    visibility: 'PUBLIC',
    metadata: { location: 'Academic Block C', affected: '5 departments' },
  },
  {
    sourceModule: 'STUDENT_WELFARE',
    title: 'Placement Drive: TCS Digital',
    description: 'Final round interviews for shortlisted candidates. Report to Placement Cell by 9 AM.',
    startTime: hoursFromNow(1),
    endTime: hoursFromNow(5),
    eventType: 'MEETING',
    visibility: 'PUBLIC',
    metadata: { location: 'Placement Hall', students: 45, company: 'TCS' },
  },

  // === RECURRING EVENTS ===
  {
    sourceModule: 'ACADEMIC_AFFAIRS',
    title: 'Weekly Faculty Tea',
    description: 'Informal networking session every Friday.',
    startTime: daysFromNow(4, 16),
    endTime: daysFromNow(4, 17),
    eventType: 'MEETING',
    visibility: 'MODULE_ONLY',
    recurrenceRule: 'FREQ=WEEKLY;BYDAY=FR',
    metadata: { location: 'Faculty Lounge' },
  },
  {
    sourceModule: 'INFRASTRUCTURE',
    title: 'Campus Safety Drill',
    description: 'Monthly fire safety and evacuation drill.',
    startTime: daysFromNow(10, 11),
    endTime: daysFromNow(10, 12),
    eventType: 'TASK',
    visibility: 'PUBLIC',
    recurrenceRule: 'FREQ=MONTHLY;BYMONTHDAY=10',
    metadata: { location: 'All Buildings', mandatory: true },
  },
]

async function main() {
  console.log('🌱 Seeding filler events for demo...')

  // Get admin user (Sushobhan Sir)
  const admin = await prisma.user.findFirst({
    where: { isSystemAdmin: true },
  })

  if (!admin) {
    console.error('❌ No admin user found! Please run seed.ts first.')
    return
  }

  console.log(`✅ Using admin: ${admin.email} (ID: ${admin.id})`)

  // Clear existing events (optional - comment out if you want to keep existing)
  const existingCount = await prisma.calendarEvent.count()
  console.log(`📊 Found ${existingCount} existing events`)

  // Create filler events
  let created = 0
  for (const eventData of fillerEvents) {
    const event = await prisma.calendarEvent.create({
      data: {
        ...eventData,
        eventType: eventData.eventType as EventType,
        visibility: eventData.visibility as Visibility,
        createdBy: admin.id,
        metadata: eventData.metadata as any,
      },
    })
    created++

    // Create reminders for deadlines and high-priority events
    if (eventData.eventType === 'DEADLINE' || eventData.metadata?.priority === 'URGENT' || eventData.metadata?.priority === 'HIGH') {
      // 1 day before reminder
      await prisma.reminder.create({
        data: {
          eventId: event.id,
          createdBy: admin.id,
          reminderType: 'DEADLINE_APPROACHING',
          minutesBefore: 1440, // 24 hours
          channel: 'BOTH',
          message: `Deadline approaching: ${event.title}`,
          scheduledAt: new Date(event.startTime.getTime() - 1440 * 60000),
        },
      })

      // 1 hour before reminder
      await prisma.reminder.create({
        data: {
          eventId: event.id,
          createdBy: admin.id,
          reminderType: 'BEFORE_EVENT',
          minutesBefore: 60,
          channel: 'IN_APP',
          message: `${event.title} in 1 hour`,
          scheduledAt: new Date(event.startTime.getTime() - 60 * 60000),
        },
      })
    }

    // Create reminders for all meetings
    if (eventData.eventType === 'MEETING') {
      await prisma.reminder.create({
        data: {
          eventId: event.id,
          createdBy: admin.id,
          reminderType: 'BEFORE_EVENT',
          minutesBefore: 30,
          channel: 'IN_APP',
          message: `Meeting starts in 30 minutes: ${event.title}`,
          scheduledAt: new Date(event.startTime.getTime() - 30 * 60000),
        },
      })
    }

    // Create audit log entry
    await prisma.auditLog.create({
      data: {
        action: 'CREATE',
        eventId: event.id,
        userId: admin.id,
        ipAddress: '127.0.0.1',
        details: { sourceModule: eventData.sourceModule, title: eventData.title, seeded: true },
      },
    })
  }

  // Mark some reminders as already sent (for demo purposes)
  const pastReminders = await prisma.reminder.findMany({
    where: {
      scheduledAt: { lt: NOW },
      status: 'PENDING',
    },
    take: 10,
  })

  for (const r of pastReminders) {
    await prisma.reminder.update({
      where: { id: r.id },
      data: { status: 'SENT', sentAt: NOW },
    })
  }

  // Create some notifications for the admin
  const notifications = [
    { type: 'DEADLINE_ALERT', title: 'Urgent: Grade Submission Due Today', message: 'Final grades must be submitted by 5 PM' },
    { type: 'REMINDER', title: 'Campus Safety Drill Tomorrow', message: 'Monthly fire safety drill at 11 AM' },
    { type: 'TASK_ASSIGNED', title: 'New Task: Review HVAC Maintenance', message: 'Library AC maintenance scheduled for tomorrow' },
    { type: 'EVENT_UPDATE', title: 'Convocation Schedule Updated', message: 'Chief Guest confirmed: Dr. K. Radhakrishnan' },
  ]

  for (const n of notifications) {
    await prisma.notification.create({
      data: {
        recipientId: admin.id,
        type: n.type as any,
        title: n.title,
        message: n.message,
      },
    })
  }

  console.log(`\n✅ Created ${created} filler events with reminders and audit logs`)
  console.log(`📊 Total events in database: ${await prisma.calendarEvent.count()}`)
  console.log(`🔔 Total reminders: ${await prisma.reminder.count()}`)
  console.log(`📬 Total notifications: ${await prisma.notification.count()}`)
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
