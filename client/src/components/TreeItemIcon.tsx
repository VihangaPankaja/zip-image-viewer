import { useState } from "react";
import type { ExplorerNode } from "./TreeExplorer";
import { classifyNodeKind } from "../lib/mimeTypeSystem";
import { Folder, File, FileImage, FileVideo, FileAudio, FileText, FileArchive } from "lucide-react";
function iconForNode(node: ExplorerNode | null | undefined) {
  if (!node || node.type === "directory") return <Folder size={14} />;
  const ext = (node.extension || "").toLowerCase();
  const kind = classifyNodeKind(node);
  if (kind === "image") return <FileImage size={14} />;
  if (kind === "video") return <FileVideo size={14} />;
  if (kind === "audio") return <FileAudio size={14} />;
  if (kind === "text" || kind === "pdf") return <FileText size={14} />;
  if (["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"].includes(ext))
    return <FileArchive size={14} />;
  return <File size={14} />;
}

export function TreeItemIcon({
  node,
  thumbnail,
  checked,
}: {
  node: ExplorerNode;
  thumbnail?: string;
  checked?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  if (checked !== undefined) return checked ? "☑" : "☐";
  if (thumbnail && thumbnail !== failed)
    return <img alt="" loading="lazy" src={thumbnail} onError={() => setFailed(thumbnail)} />;
  return iconForNode(node);
}
