import { describe, expect, it } from "vitest";
import {
  advanceOccurrence,
  computeReminderFireTimes,
  formatTimeInViewerZone,
  resolveZonedDateTime,
  validCivilDate,
  validDurationMinutes,
  validRecurrenceSpec,
  validTaskReminders,
  validTimeZone,
  validWallTime,
} from "./schedule";

describe("schedule validators", () => {
  it("validates dates, wall times, zones, durations, recurrences and reminders", () => {
    expect(validCivilDate("2027-01-31")).toBe(true);
    expect(validCivilDate("2027-02-29")).toBe(false);
    expect(validCivilDate("2028-02-29")).toBe(true);
    expect(validWallTime("09:05")).toBe(true);
    expect(validWallTime("24:00")).toBe(false);
    expect(validTimeZone("Asia/Kolkata")).toBe(true);
    expect(validTimeZone("America/New_York")).toBe(true);
    expect(validTimeZone("Not/A_Zone")).toBe(false);
    expect(validDurationMinutes(45)).toBe(true);
    expect(validDurationMinutes(0)).toBe(false);
    expect(validDurationMinutes(1441)).toBe(false);
    expect(
      validRecurrenceSpec({ frequency: "monthly", mode: "schedule", interval: 1, anchorDay: 31 }),
    ).toBe(true);
    expect(
      validRecurrenceSpec({ frequency: "weekly", mode: "schedule", interval: 0 }),
    ).toBe(false);
    expect(
      validTaskReminders([
        { id: "r1", kind: "relative", offsetMinutes: 30 },
        { id: "r2", kind: "fixed", date: "2026-12-30", time: "12:00", timeZone: "Asia/Kolkata" },
      ]),
    ).toBe(true);
    expect(
      validTaskReminders([
        { id: "dup", kind: "relative", offsetMinutes: 10 },
        { id: "dup", kind: "relative", offsetMinutes: 30 },
      ]),
    ).toBe(false);
  });
});

describe("reliability fixtures C07 to C32", () => {
  it("C07: weekly Mon 28 Dec completed Tue 29 Dec advances to Mon 4 Jan", () => {
    const result = advanceOccurrence(
      "2026-12-28",
      { frequency: "weekly", mode: "schedule", interval: 1, anchorDate: "2026-12-28" },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2027-01-04");
  });

  it("C08: every! week from Mon 28 Dec completed Tue 29 Dec advances to Tue 5 Jan", () => {
    const result = advanceOccurrence(
      "2026-12-28",
      { frequency: "weekly", mode: "after-completion", interval: 1 },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2027-01-05");
  });

  it("C09: daily task from 28 Dec completed 29 Dec advances to 30 Dec", () => {
    const result = advanceOccurrence(
      "2026-12-28",
      { frequency: "daily", mode: "schedule", interval: 1 },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2026-12-30");
  });

  it("C10: weekly Monday from 7 Dec completed 29 Dec skips backlog to 4 Jan", () => {
    const result = advanceOccurrence(
      "2026-12-07",
      { frequency: "weekly", mode: "schedule", interval: 1 },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2027-01-04");
  });

  it("C12: every other day starting 29 Dec completed 29 Dec advances to 31 Dec", () => {
    const result = advanceOccurrence(
      "2026-12-29",
      { frequency: "daily", mode: "schedule", interval: 2 },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2026-12-31");
  });

  it("C13 and C14: daily until 31 Dec finishes after 31 Dec completion", () => {
    const first = advanceOccurrence(
      "2026-12-30",
      { frequency: "daily", mode: "schedule", interval: 1, untilDate: "2026-12-31" },
      "2026-12-30",
    );
    expect(first.nextDueDate).toBe("2026-12-31");
    const last = advanceOccurrence(first.nextDueDate!, first.nextRecurrence!, "2026-12-31");
    expect(last.nextDueDate).toBeNull();
    expect(last.nextRecurrence).toBeNull();
  });

  it("C15: Mon and Fri completed Mon 28 Dec on Tue 29 Dec advances to Fri 1 Jan", () => {
    const result = advanceOccurrence(
      "2026-12-28",
      { frequency: "weekly", mode: "schedule", interval: 1, daysOfWeek: [1, 5] },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2027-01-01");
    const reminders = computeReminderFireTimes(
      result.nextDueDate,
      "20:00",
      "Asia/Kolkata",
      [{ id: "r1", kind: "relative", offsetMinutes: 30 }],
    );
    expect(reminders).toEqual([
      { reminderId: "r1", fireAtIso: "2027-01-01T14:00:00.000Z" },
    ]);
  });

  it("C17: one-off move from Mon 28 Dec to Tue 29 Dec still completes to Mon 4 Jan", () => {
    const result = advanceOccurrence(
      "2026-12-29",
      { frequency: "weekly", mode: "schedule", interval: 1, anchorDate: "2026-12-28" },
      "2026-12-29",
    );
    expect(result.nextDueDate).toBe("2027-01-04");
  });

  it("C19: annual 10 Dec moved once to 15 Jan 2027 completes to 10 Dec 2027", () => {
    const result = advanceOccurrence(
      "2027-01-15",
      {
        frequency: "yearly",
        mode: "schedule",
        interval: 1,
        anchorDay: 10,
        anchorDate: "2026-12-10",
      },
      "2027-01-15",
    );
    expect(result.nextDueDate).toBe("2027-12-10");
  });

  it("C26: relative reminder recomputes while fixed reminder stays fixed", () => {
    const reminders = computeReminderFireTimes(
      "2026-12-30",
      "17:00",
      "Asia/Kolkata",
      [
        { id: "rel", kind: "relative", offsetMinutes: 30 },
        { id: "fix", kind: "fixed", date: "2026-12-30", time: "12:00", timeZone: "Asia/Kolkata" },
      ],
    );
    expect(reminders).toEqual([
      { reminderId: "rel", fireAtIso: "2026-12-30T11:00:00.000Z" },
      { reminderId: "fix", fireAtIso: "2026-12-30T06:30:00.000Z" },
    ]);
  });

  it("C27: monthly on 31 Jan 2027 clamps Feb to 28 and restores Mar 31", () => {
    const feb = advanceOccurrence(
      "2027-01-31",
      {
        frequency: "monthly",
        mode: "schedule",
        interval: 1,
        anchorDay: 31,
        anchorDate: "2027-01-31",
      },
      "2027-01-31",
    );
    expect(feb.nextDueDate).toBe("2027-02-28");
    expect(feb.nextRecurrence?.anchorDay).toBe(31);
    const mar = advanceOccurrence(feb.nextDueDate!, feb.nextRecurrence!, "2027-02-28");
    expect(mar.nextDueDate).toBe("2027-03-31");
  });

  it("C28: annual 29 Feb 2028 clamps non-leap years and restores 29 Feb 2032", () => {
    const y2029 = advanceOccurrence(
      "2028-02-29",
      {
        frequency: "yearly",
        mode: "schedule",
        interval: 1,
        anchorDay: 29,
        anchorDate: "2028-02-29",
      },
      "2028-02-29",
    );
    expect(y2029.nextDueDate).toBe("2029-02-28");
    const y2030 = advanceOccurrence(y2029.nextDueDate!, y2029.nextRecurrence!, "2029-02-28");
    const y2031 = advanceOccurrence(y2030.nextDueDate!, y2030.nextRecurrence!, "2030-02-28");
    const y2032 = advanceOccurrence(y2031.nextDueDate!, y2031.nextRecurrence!, "2031-02-28");
    expect(y2032.nextDueDate).toBe("2032-02-29");
  });

  it("C29 and C30: fixed Kolkata time converts to London while floating keeps wall time", () => {
    const fixed = formatTimeInViewerZone("2026-12-30", "09:00", "Asia/Kolkata", "Europe/London");
    expect(fixed.date).toBe("2026-12-30");
    expect(fixed.time).toBe("03:30");
    expect(fixed.isFloating).toBe(false);

    const floating = formatTimeInViewerZone("2026-12-30", "09:00", null, "Europe/London");
    expect(floating.date).toBe("2026-12-30");
    expect(floating.time).toBe("09:00");
    expect(floating.isFloating).toBe(true);
  });

  it("C31: New York spring gap 2027-03-14 02:30 shifts cleanly to 03:30 EDT preserving minutes", () => {
    const resolved = resolveZonedDateTime("2027-03-14", "02:30", "America/New_York");
    expect(resolved.status).toBe("gap");
    expect(resolved.adjustedDate).toBe("2027-03-14");
    expect(resolved.adjustedTime).toBe("03:30");
    expect(resolved.offsetLabel).toBe("UTC-04:00");
    const alert = computeReminderFireTimes(
      resolved.adjustedDate,
      resolved.adjustedTime,
      "America/New_York",
      [{ id: "r1", kind: "relative", offsetMinutes: 30 }],
    );
    expect(alert[0].fireAtIso).toBe("2027-03-14T07:00:00.000Z");
  });

  it("C32: New York fall fold 2027-11-07 01:45 picks first occurrence UTC-04:00", () => {
    const resolved = resolveZonedDateTime("2027-11-07", "01:45", "America/New_York");
    expect(resolved.status).toBe("fold");
    expect(resolved.adjustedTime).toBe("01:45");
    expect(resolved.offsetLabel).toBe("UTC-04:00");
    expect(resolved.secondOffsetLabel).toBe("UTC-05:00");
    const alert = computeReminderFireTimes(
      resolved.adjustedDate,
      resolved.adjustedTime,
      "America/New_York",
      [{ id: "r1", kind: "relative", offsetMinutes: 30 }],
    );
    expect(alert[0].fireAtIso).toBe("2027-11-07T05:15:00.000Z");
  });
});
