// Stages of a job notice, in the order a notice moves through them.
export const JOB_STAGES = [
  { value: "upcoming", label: "Upcoming" },
  { value: "live", label: "Live" },
  { value: "admit_card", label: "Admit card" },
  { value: "exam_scheduled", label: "Exam" },
  { value: "result", label: "Result" },
  { value: "closed", label: "Closed" },
] as const;

export const JOB_TYPES = [
  { value: "private", label: "Company" },
  { value: "govt", label: "Government" },
] as const;
