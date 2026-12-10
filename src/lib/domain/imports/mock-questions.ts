import type { ImportColumn } from "@/lib/domain/excel";

export const MOCK_SHEET = "Questions";

// The question template. Shared by the download route and the upload action.
export const MOCK_COLUMNS: ImportColumn[] = [
  { key: "question", header: "Question", required: true, width: 60, help: "The question text.", example: "What is 15% of 200?" },
  { key: "optionA", header: "Option A", required: true, width: 24, help: "First choice.", example: "20" },
  { key: "optionB", header: "Option B", required: true, width: 24, help: "Second choice.", example: "30" },
  { key: "optionC", header: "Option C", width: 24, help: "Optional. Fill the choices in order.", example: "35" },
  { key: "optionD", header: "Option D", width: 24, help: "Optional.", example: "40" },
  { key: "optionE", header: "Option E", width: 24, help: "Optional.", example: "" },
  { key: "optionF", header: "Option F", width: 24, help: "Optional.", example: "" },
  { key: "correct", header: "Right answer", required: true, aliases: ["Correct", "Answer", "Correct answer"], options: ["A", "B", "C", "D", "E", "F"], width: 14, help: "The letter of the right choice.", example: "B" },
  { key: "marks", header: "Marks", width: 10, help: "Blank means 1.", example: "1" },
  { key: "explanation", header: "Explanation", width: 50, help: "Optional. Shown to students after they submit, if the test allows it.", example: "15% of 200 = 0.15 × 200 = 30" },
];

export const MOCK_NOTES = [
  "Mock test questions: one question per row.",
  "Fill at least Option A and Option B. Leave unused options blank, at the end.",
  "Right answer is the letter of the correct option, such as B.",
];
