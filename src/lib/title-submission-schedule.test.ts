import { expect, it } from "vitest";
import { titleSubmissionSchedule } from "./title-submission-schedule";
it("informs students of one week of processing", () => {
  expect(titleSubmissionSchedule.processingWeeks).toBe(1);
});
it("identifies Monday as the delivery day in WITA", () => {
  expect(titleSubmissionSchedule.deliveryWeekday).toBe(1);
  expect(titleSubmissionSchedule.timezone).toBe("Asia/Makassar");
});