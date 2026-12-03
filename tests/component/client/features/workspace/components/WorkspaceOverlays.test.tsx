import { render, screen } from "@testing-library/react";
import { WorkspaceOverlays } from "../../../../../../client/src/features/workspace/components/WorkspaceOverlays";

describe("WorkspaceOverlays", () => {
  it("renders the slideshow in a native dialog", () => {
    render(
      <WorkspaceOverlays
        currentFolderImages={["one.jpg"]}
        currentFolderImageItems={[]}
        currentImageIndex={0}
        explorerModalOpen={false}
        formatBytes={() => "1 KB"}
        formatDate={() => "Today"}
        nextImageName=""
        nextImagePath="one.jpg"
        onCloseExplorer={vi.fn()}
        onCloseSlideshow={vi.fn()}
        onSelectPath={vi.fn()}
        previousImageName=""
        previousImagePath="one.jpg"
        readingRtl={false}
        selectedImagePreviewUrl="/one.jpg"
        selectedImageUrl=""
        selectedKind="image"
        selectedNode={{ name: "one.jpg" }}
        selectedPath="one.jpg"
        setExplorerModalOpen={vi.fn()}
        setReadingRtl={vi.fn()}
        setSlideshowChromeHidden={vi.fn()}
        setSlideshowFitMode={vi.fn()}
        slideshowChromeHidden={false}
        slideshowFitMode="best-fit"
        slideshowOpen
        sortedTree={null}
      />,
    );

    expect(screen.getByRole("dialog")).toHaveProperty("tagName", "DIALOG");
  });
});
