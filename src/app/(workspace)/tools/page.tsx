import { PageHeading } from "@/components/Shell";
import { ToolDirectory } from "@/components/ToolDirectory";
import { tools } from "@/server/tools";
export default function Tools() {
  return (
    <>
      <PageHeading
        title="Tools"
        description="Everything your assistant can do, and the scope each action needs."
      />
      <ToolDirectory
        tools={tools
          .filter((tool) => !tool.hidden)
          .map(({ name, title, description, write, scope, destructive }) => ({
            name,
            title,
            description,
            write,
            scope,
            destructive,
          }))}
      />
    </>
  );
}
