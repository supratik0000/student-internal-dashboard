// Fills in Edutech by Alekhya Shee's details, taken from its Google Maps listing and the
// "Admissions Open" poster on it: name, address, phones, email, logo, branches and courses.
// Safe to run again: it only adds what is missing. Run with: npm run db:centre
//
// Course fees and durations are not on the poster. The ones below are placeholders, so
// set the real ones in Courses before using them.
import { copyFile, mkdir, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema as s } from "@/db";

const CENTRE = {
  name: "Edutech by Alekhya Shee",
  address: "CE/31, Rajarhat Main Rd, Jyangra, Chowmatha, Kolkata, West Bengal 700059",
  phone: "8420240975",
  altPhone: "8420053119",
  email: "edutech.alekhya@gmail.com",
};

// The Maps listing is on Rajarhat Main Road at Jyangra, by Baguiati. The poster names the
// other branches without addresses.
const BRANCHES = [
  { name: "Baguiati", address: CENTRE.address },
  { name: "Salt Lake (near IEM)", address: null },
  { name: "Shyambazar", address: null },
  { name: "Jadavpur", address: null },
];

type Course = {
  code: string;
  name: string;
  months: number;
  fee: number;
  description: string;
  subjects: string[];
  monthly?: boolean;
};

const COURSES: Course[] = [
  {
    code: "AI", name: "AI & Generative AI", months: 6, fee: 45000,
    description: "Hands-on generative AI, agents and deep learning, with live projects.",
    subjects: ["Applied Generative AI & LLM Engineering", "Agentic AI & Autonomous Systems", "Full-Stack AI Apps (RAG & LangChain)", "Deep Learning & Computer Vision"],
  },
  {
    code: "MLDS", name: "Machine Learning & Data Science", months: 6, fee: 40000,
    description: "Machine learning from data to deployment.",
    subjects: ["End-to-End Machine Learning & MLOps", "Data Science & Predictive Analytics", "Applied AI & ML for Engineers"],
  },
  {
    code: "ADVP", name: "Advanced Programming", months: 4, fee: 30000,
    description: "Python, C++, Rust and Go for high-performance systems.",
    subjects: ["Advanced Python for AI & Data Engineering", "Systems Programming with C++ & Rust", "Cloud-Native Backend Engineering with Go"],
  },
  {
    code: "JAVA", name: "Java Full Stack & Backend", months: 5, fee: 35000,
    description: "Core and advanced Java with Spring Boot and microservices.",
    subjects: ["Core & Advanced Java (J2SE & J2EE)", "JDBC", "Spring Framework & Spring Boot", "Microservices, REST APIs, Hibernate / JPA", "Python / Django / Node.js"],
  },
  {
    code: "WEB", name: "Frontend Web Technologies", months: 4, fee: 25000,
    description: "Modern frontend development.",
    subjects: ["HTML5, CSS3 & Bootstrap", "JavaScript (ES6+) & TypeScript", "React.js, Angular, Next.js"],
  },
  {
    code: "DBMS", name: "Database Management (SQL & NoSQL)", months: 2, fee: 15000,
    description: "Relational and NoSQL databases.",
    subjects: ["MySQL", "Oracle SQL / PL-SQL", "PostgreSQL", "MongoDB", "Redis"],
  },
  {
    code: "CLOUD", name: "Cloud Computing", months: 3, fee: 20000,
    description: "AWS, Azure and Google Cloud.",
    subjects: ["AWS", "Microsoft Azure", "Google Cloud Platform"],
  },
  {
    code: "DEVOPS", name: "DevOps & Deployment", months: 3, fee: 22000,
    description: "Build, ship and run applications.",
    subjects: ["Linux", "Git & GitHub", "Docker", "Kubernetes", "Jenkins", "Terraform"],
  },
  {
    code: "CYBER", name: "Cyber Security", months: 4, fee: 30000,
    description: "Preparation for leading cyber security certificates.",
    subjects: ["Certified Ethical Hacker (CEH)", "CompTIA Security+", "Google Cybersecurity Certificate", "Cisco CyberOps Associate", "NPTEL / IIT Cyber Security"],
  },
  {
    code: "PLACE", name: "Placement Preparation", months: 3, fee: 12000,
    description: "For B.Tech (all branches), M.Tech, BCA, MCA, B.Sc and M.Sc graduates.",
    subjects: ["150+ Companies' Previous Year Papers", "Mock Interviews & Resume Building", "HR Referrals & Career Guidance", "Campus Drive Preparation"],
  },
  {
    code: "COMM", name: "Placement Course for B.Com & BA", months: 3, fee: 18000,
    description: "Job-ready accounting and office skills.",
    subjects: ["Tally Prime, GST & Income Tax Filing", "Advanced Excel", "SAP FICO / S4 HANA"],
  },
  {
    code: "DM", name: "Digital Marketing", months: 2, fee: 15000,
    description: "Online advertising and content.",
    subjects: ["Google Ads & Meta Ads", "Content Marketing", "Canva, ChatGPT & AI Tools"],
  },
  {
    code: "CST", name: "Computer Science Tuition (Class 10, 11 & 12)", months: 12, fee: 24000, monthly: true,
    description: "Programming, practical classes, doubt clearing and board exam preparation for WBCHSE, ICSE and CBSE.",
    subjects: ["WBCHSE", "ICSE", "CBSE"],
  },
];

async function saveLogo(centreId: string, uploadedBy: string | null) {
  const [centre] = await db.select({ logoUrl: s.centres.logoUrl }).from(s.centres).where(eq(s.centres.id, centreId));
  if (centre.logoUrl) return false;
  const source = path.join(process.cwd(), "scripts", "assets", "edutech-logo.png");
  const root = process.env.UPLOAD_DIR ?? path.join(process.cwd(), "uploads");
  const id = randomUUID();
  await mkdir(root, { recursive: true });
  await copyFile(source, path.join(root, `${id}.png`));
  await db.insert(s.uploadedFiles).values({
    id,
    kind: "logo",
    originalName: "edutech-logo.png",
    mimeType: "image/png",
    sizeBytes: (await stat(source)).size,
    storageKey: `${id}.png`,
    uploadedBy,
  });
  await db.update(s.centres).set({ logoUrl: `/files/${id}` }).where(eq(s.centres.id, centreId));
  return true;
}

async function main() {
  const [centre] = await db.select().from(s.centres).limit(1);
  if (!centre) throw new Error("No centre found. Run npm run db:seed first.");
  const [admin] = await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.role, "super_admin")).limit(1);

  await db.update(s.centres).set(CENTRE).where(eq(s.centres.id, centre.id));
  const logoAdded = await saveLogo(centre.id, admin?.id ?? null);

  // The sample "Main Branch" becomes Baguiati, so its students and batches stay where they are.
  await db.update(s.branches).set({ name: BRANCHES[0].name, address: BRANCHES[0].address, phone: CENTRE.phone, email: CENTRE.email })
    .where(and(eq(s.branches.centreId, centre.id), eq(s.branches.name, "Main Branch")));
  let branchesAdded = 0;
  for (const b of BRANCHES) {
    const [found] = await db.select({ id: s.branches.id }).from(s.branches).where(and(eq(s.branches.centreId, centre.id), eq(s.branches.name, b.name)));
    if (found) continue;
    await db.insert(s.branches).values({ centreId: centre.id, name: b.name, address: b.address, phone: CENTRE.phone, email: CENTRE.email });
    branchesAdded++;
  }

  let coursesAdded = 0;
  for (const c of COURSES) {
    const [found] = await db.select({ id: s.courses.id }).from(s.courses).where(and(eq(s.courses.centreId, centre.id), eq(s.courses.code, c.code)));
    if (found) continue;
    const [course] = await db
      .insert(s.courses)
      .values({ centreId: centre.id, code: c.code, name: c.name, description: c.description, durationMonths: c.months, totalFee: c.fee })
      .returning({ id: s.courses.id });
    await db.insert(s.subjects).values(c.subjects.map((name) => ({ courseId: course.id, name })));
    await db.insert(s.feePlans).values(
      c.monthly
        ? [{ courseId: course.id, name: "Monthly", type: "monthly" as const, totalAmount: c.fee, instalmentCount: c.months }]
        : [
            { courseId: course.id, name: "One-time", type: "one_time" as const, totalAmount: Math.round((c.fee * 0.95) / 100) * 100, instalmentCount: 1 },
            { courseId: course.id, name: "3 Instalments", type: "instalments" as const, totalAmount: c.fee, instalmentCount: 3 },
            // The app splits what is left after the advance into instalmentCount - 1 parts.
            { courseId: course.id, name: "Advance + 2 parts", type: "advance" as const, totalAmount: c.fee, instalmentCount: 3, advanceAmount: Math.round(c.fee / 3 / 1000) * 1000 },
          ],
    );
    coursesAdded++;
  }

  // Sample batches with no branch would otherwise show no address.
  const [baguiati] = await db.select({ id: s.branches.id }).from(s.branches).where(eq(s.branches.name, BRANCHES[0].name)).limit(1);
  if (baguiati) await db.update(s.batches).set({ branchId: baguiati.id }).where(isNull(s.batches.branchId));

  console.log(`Centre details saved for ${CENTRE.name}.`);
  console.log(`Logo ${logoAdded ? "added" : "already set"}. Branches added: ${branchesAdded}. Courses added: ${coursesAdded}.`);
  console.log("Course fees and durations are placeholders. Set the real ones in Courses.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
