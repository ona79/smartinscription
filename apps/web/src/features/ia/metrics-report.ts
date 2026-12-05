import { readFileSync } from "node:fs";
import path from "node:path";
import bundledMetrics from "./metrics.json";

export interface FeatureImportanceItem {
  feature: string;
  label: string;
  importance: number;
}

export interface IaMetricsReport {
  source: string;
  trained_at: string;
  split_strategy: string;
  affluence: {
    train_size: number;
    test_size: number;
    mae: number;
    rmse: number;
    r2: number;
    baseline?: {
      method: string;
      mae: number;
      rmse: number;
    };
    baseline_by_ufr?: {
      method: string;
      mae: number;
      rmse: number;
    };
    feature_importances: FeatureImportanceItem[];
  };
  anomalies: {
    train_size: number;
    test_size: number;
    confusion_matrix: {
      tn: number;
      fp: number;
      fn: number;
      tp: number;
    };
    precision: number;
    recall: number;
    f1: number;
  };
}

/**
 * Charge `services/ia/artifacts/metrics.json` en local si présent,
 * sinon utilise `apps/web/src/features/ia/metrics.json` embarqué dans le build Vercel.
 */
export function getIaMetricsReport(): IaMetricsReport {
  const candidates = [
    path.resolve(process.cwd(), "../../services/ia/artifacts/metrics.json"),
    path.resolve(process.cwd(), "services/ia/artifacts/metrics.json"),
  ];

  for (const filePath of candidates) {
    try {
      const raw = readFileSync(filePath, "utf-8");
      return JSON.parse(raw) as IaMetricsReport;
    } catch {
      // Passe au chemin suivant ou au fichier JSON embarqué.
    }
  }

  return bundledMetrics as IaMetricsReport;
}
