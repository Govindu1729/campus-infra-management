-- AlterTable: add EVENT to the EventType enum (reminder-first quick-create UI
-- exposes a generic "Event" type alongside Reminder/Meeting/Deadline/Task/Milestone).
ALTER TABLE `calendar_events` MODIFY COLUMN `eventType` ENUM('MEETING', 'TASK', 'REMINDER', 'DEADLINE', 'MILESTONE', 'EVENT') NOT NULL DEFAULT 'MEETING';
