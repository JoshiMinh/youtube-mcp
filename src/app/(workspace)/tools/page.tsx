import { PageHeading } from "@/components/Shell";
import { ToolDirectory } from "@/components/ToolDirectory";
import { tools } from "@/server/tools";
export default function Tools() {
  return (
    <>
      <PageHeading
        eyebrow="A TOOL FOR THE TASK"
        title="What would you like to do?"
        description="Official API capabilities, clear permissions, and no hidden actions."
      />
      <ToolDirectory
        tools={tools.map(
          ({ name, title, description, write, scope, destructive }) => ({
            name,
            title,
            description,
            write,
            scope,
            destructive,
          }),
        )}
      />
    </>
  );
}
