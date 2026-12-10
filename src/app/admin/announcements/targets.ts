import "server-only";
import { branchScope } from "@/lib/access";
import type { CurrentUser } from "@/lib/auth";
import { listBatches, listBranches } from "@/lib/queries";
import { batchLabel } from "@/components/academics/helpers";

// The branches and batches this admin can post a notice to. Closed ones stay on the list
// so editing an older notice doesn't quietly move it somewhere else.
export async function noticeTargets(user: CurrentUser) {
  const scope = branchScope(user);
  const [branches, batches] = await Promise.all([listBranches(), listBatches({ branchId: scope })]);
  return {
    branches: branches
      .filter((b) => !scope || b.id === scope)
      .map((b) => ({ id: b.id, name: b.isActive ? b.name : `${b.name} - closed` })),
    batches: batches.map((b) => ({ id: b.id, label: batchLabel(b) })),
    wholeCentre: !scope,
  };
}
