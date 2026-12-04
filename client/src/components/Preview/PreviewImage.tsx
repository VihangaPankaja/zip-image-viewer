import { useState } from "react";

export function PreviewImage({
  name,
  url,
  cachedUrl,
}: {
  name: string;
  url: string;
  cachedUrl: string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failedSource, setFailedSource] = useState("");
  const source = attempt
    ? `${url}${url.includes("?") ? "&" : "?"}retry=${attempt}`
    : cachedUrl || url;
  return failedSource && failedSource === source ? (
    <div className="empty-card" role="alert">
      <p>Image preview unavailable.</p>
      <button className="ghost-button" type="button" onClick={() => setAttempt(attempt + 1)}>
        Retry preview
      </button>
    </div>
  ) : (
    <img key={source} src={source} alt={name} onError={() => setFailedSource(source)} />
  );
}
