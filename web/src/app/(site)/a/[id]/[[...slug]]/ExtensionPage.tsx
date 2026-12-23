import { ExtensionFrame } from "@/components/extension/ExtensionFrame";
import { extensionView } from "@/lib/extension-view";
import { WorkPageParts, type WorkPageProps } from "./WorkPageParts";

export function ExtensionPage(page: WorkPageProps) {
  const extension = extensionView(page.work);
  return (
    <WorkPageParts
      {...page}
      facts={
        extension.lowest
          ? [
              {
                label: `Lowest ${extension.app} version`,
                value: extension.lowest,
              },
            ]
          : []
      }
    >
      {(frame) => <ExtensionFrame {...frame} extension={extension} />}
    </WorkPageParts>
  );
}
