export const PAGE_SIZE = 50;

// Reads ?page= from search params. Anything invalid becomes page 1.
export function parsePage(value: string | string[] | undefined) {
  const n = Number(typeof value === "string" ? value : 1);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function pageOffset(page: number, pageSize = PAGE_SIZE) {
  return (page - 1) * pageSize;
}
