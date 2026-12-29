import { JobView } from "@/components/JobView";
import { ownedPage } from "@/server/dashboard";
import { job } from "@/server/jobs";
export const dynamic = "force-dynamic";
export default async function Job({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id, record } = await ownedPage(params, job);
  return <JobView id={id} job={record} />;
}
