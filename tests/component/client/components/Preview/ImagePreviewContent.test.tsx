import { fireEvent, render, screen } from "@testing-library/react";
import { ImagePreviewContent } from "../../../../../client/src/components/Preview/ImagePreviewContent";

describe("ImagePreviewContent", () => {
  it("uses a native disclosure for folder thumbnails", () => {
    const select = vi.fn();
    render(
      <ImagePreviewContent
        currentFolderImageItems={[
          { name: "one.jpg", path: "one.jpg", thumbnailUrl: "/one" },
          { name: "two.jpg", path: "two.jpg", thumbnailUrl: "/two" },
        ]}
        currentFolderImages={["one.jpg", "two.jpg"]}
        currentImageIndex={0}
        formatBytes={() => "1 KB"}
        formatDate={() => "Today"}
        previewQuality="balanced"
        previewQualityOptions={[{ value: "balanced", label: "Balanced" }]}
        selectedImagePreviewUrl="/one"
        selectedImageSrc=""
        selectedNode={{ name: "one.jpg", path: "one.jpg", type: "file" }}
        selectedPath="one.jpg"
        setPreviewQuality={vi.fn()}
        setSelectedPath={select}
      />,
    );

    expect(screen.getByText("Folder thumbnails").closest("details")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Nearby images" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Previous image" }));
    expect(select).toHaveBeenCalledWith("two.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("group", { name: "Image preview" })).toHaveAttribute("tabindex", "0");
    fireEvent.click(screen.getByRole("button", { name: "Fit image" }));
    expect(screen.getByRole("group", { name: "Image preview" })).not.toHaveAttribute("tabindex");
    fireEvent.error(screen.getAllByRole("img", { name: "one.jpg" })[0]);
    expect(screen.getByRole("alert")).toHaveTextContent("Image preview unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry preview" }));
    expect(screen.getAllByRole("img", { name: "one.jpg" })[0]).toHaveAttribute(
      "src",
      expect.stringContaining("retry="),
    );
  });
});
