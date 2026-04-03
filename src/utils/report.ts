import { ExtractionRecord, HealthStatus, ValidationResult } from "../types";

export function deriveOverallHealth(
  extractions: ExtractionRecord[],
  validation?: ValidationResult | null
): HealthStatus {
  const hasCriticalFlags = extractions.some((record) =>
    record.flags.some((flag) => flag.severity === "CRITICAL")
  );
  const hasExpired = extractions.some((record) => record.isExpired);
  const hasWarn = extractions.some((record) =>
    record.flags.some((flag) => flag.severity === "HIGH" || flag.severity === "MEDIUM")
  );
  const hasNearExpiry = extractions.some((record) => {
    const days = record.validity?.daysUntilExpiry;
    return typeof days === "number" && days <= 90;
  });

  if (hasCriticalFlags || hasExpired || validation?.overallStatus === "REJECTED") {
    return "CRITICAL";
  }

  if (hasWarn || hasNearExpiry || validation?.overallStatus === "CONDITIONAL") {
    return "WARN";
  }

  return "OK";
}
