import { ApprovalView } from "@/components/ApprovalView";
import { ownedPage } from "@/server/dashboard";
import { operation } from "@/server/operations";
export const dynamic = "force-dynamic";
export default async function Approval({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id, record } = await ownedPage(params, operation);
  return <ApprovalView id={id} op={record} />;
}
