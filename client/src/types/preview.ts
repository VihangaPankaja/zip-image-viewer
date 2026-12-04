export type PreviewKind = "image" | "video" | "audio" | "text" | "pdf" | "binary" | "directory";

export type FileNodeLike = {
  type?: "file" | "directory";
  extension?: string | null;
};
