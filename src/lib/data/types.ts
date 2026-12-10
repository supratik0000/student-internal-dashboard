import { schema as s } from "@/db";

export type StudentStatus = (typeof s.studentStatus.enumValues)[number];
export type DemoStatus = (typeof s.demoStatus.enumValues)[number];
export type LearningMode = (typeof s.learningMode.enumValues)[number];
export type StudentRow = typeof s.students.$inferSelect;
