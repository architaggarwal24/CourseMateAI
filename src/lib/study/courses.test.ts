import { describe, expect, it } from "vitest";
import { examDays, examLabel, localDay, nearestExam } from "./courses";

// 9 March 2027, late evening where the student is
const NOW = new Date(2027, 2, 9, 23, 30);

describe("an exam's countdown", () => {
  it("counts whole calendar days where the student is, not 24-hour stretches", () => {
    expect(examDays("2027-03-09", NOW)).toBe(0);
    expect(examDays("2027-03-10", NOW)).toBe(1);                  // half an hour away is still "tomorrow"
    expect(examDays("2027-03-21", NOW)).toBe(12);
    expect(examDays("2027-03-08", NOW)).toBe(-1);
    expect(examDays("2027-11-02", new Date(2027, 9, 30, 12))).toBe(3);   // across a clock change, still whole days
  });

  it("a date field's day is the student's own, and a day it names counts back to the same number", () => {
    expect(localDay(0, NOW)).toBe("2027-03-09");                   // not the 10th, which it already is in UTC for many
    expect(localDay(23, NOW)).toBe("2027-04-01");
    expect(examDays(localDay(12, NOW), NOW)).toBe(12);
  });

  it("no date, or something that is not a date, has no countdown", () => {
    for (const v of [null, undefined, "", "soon", "2027-02-30", "2027-3-1"]) expect(examDays(v, NOW)).toBeNull();
  });

  it("says it in words; a date that has passed says nothing", () => {
    expect(examLabel(0)).toBe("Exam today");
    expect(examLabel(1)).toBe("Exam tomorrow");
    expect(examLabel(12)).toBe("Exam in 12 days");
    expect(examLabel(-1)).toBeNull();
    expect(examLabel(null)).toBeNull();
  });

  it("the nearest exam still to come is the one Today mentions", () => {
    const courses = [
      { id: "a", name: "Chemistry", exam_date: "2027-04-01" }, { id: "b", name: "Biology", exam_date: "2027-03-15" },
      { id: "c", name: "History", exam_date: "2027-03-01" }, { id: "d", name: "Maths", exam_date: null },
    ];
    expect(nearestExam(courses, NOW)).toEqual({ id: "b", name: "Biology", days: 6 });
    expect(nearestExam([courses[2], courses[3]], NOW)).toBeNull();
  });
});
