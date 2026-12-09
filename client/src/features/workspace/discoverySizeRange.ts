const MEBIBYTE = 1024 ** 2;

function parseSize(value: string, fallback: number): number {
  const input = value.trim();
  if (!input) return fallback;
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(input) ? Number(input) * MEBIBYTE : Number.NaN;
}

export function discoverySizeRange({
  minimum,
  maximum,
  includeUnknown,
}: {
  minimum: string;
  maximum: string;
  includeUnknown: boolean;
}) {
  const lower = parseSize(minimum, 0);
  const upper = parseSize(maximum, Number.MAX_SAFE_INTEGER);
  const active = Boolean(minimum.trim() || maximum.trim());
  const invalid =
    !Number.isFinite(lower) ||
    !Number.isFinite(upper) ||
    lower < 0 ||
    upper > Number.MAX_SAFE_INTEGER ||
    lower > upper;

  return {
    active,
    invalid,
    matches: (bytes: number | null) =>
      !active || (!invalid && (bytes === null ? includeUnknown : bytes >= lower && bytes <= upper)),
  };
}

export function discoverySizeLabel(bytes: number | null) {
  if (bytes === null) return "Size unknown";
  if (bytes < MEBIBYTE) return `Size estimate: ${bytes.toLocaleString()} B`;
  return `Size estimate: ${(bytes / MEBIBYTE).toLocaleString(undefined, { maximumFractionDigits: 2 })} MiB`;
}
