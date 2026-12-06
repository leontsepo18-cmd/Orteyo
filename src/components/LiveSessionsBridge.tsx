import { useCallback, useEffect, useState } from "react";
import type { SealedLiveQuery } from "@neon/realtime/client";
import { useLiveQuery } from "@neon/realtime-react";
import { api } from "../api.js";

export interface LiveSessionSummary {
  id: string;
  flow_id: string;
  external_user_id: string;
  status: string;
  risk_score: number;
  amount_charged_cents: number;
  wholesale_cost_cents: number;
  builder_margin_cents: number;
  payment_paid: boolean;
  created_at: string;
  updated_at: string;
}

interface Props {
  onStatusChange: (status: string) => void;
  onRowsChanged: () => void;
}

function LiveQueryRunner({
  sealedQuery,
  refreshQuery,
  onStatusChange,
  onRowsChanged,
}: {
  sealedQuery: SealedLiveQuery<LiveSessionSummary>;
  refreshQuery: () => Promise<SealedLiveQuery<LiveSessionSummary>>;
  onStatusChange: (status: string) => void;
  onRowsChanged: () => void;
}) {
  const { data, status } = useLiveQuery(sealedQuery, { refreshQuery });

  useEffect(() => {
    onStatusChange(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    if (data !== undefined) {
      onRowsChanged();
    }
  }, [data, onRowsChanged]);

  return null;
}

export function LiveSessionsBridge({ onStatusChange, onRowsChanged }: Props) {
  const [sealedQuery, setSealedQuery] = useState<SealedLiveQuery<LiveSessionSummary> | null>(null);

  const refreshQuery = useCallback(
    () => api.sealLiveSessions() as Promise<SealedLiveQuery<LiveSessionSummary>>,
    []
  );

  useEffect(() => {
    let cancelled = false;
    void refreshQuery()
      .then((q) => {
        if (!cancelled) setSealedQuery(q);
      })
      .catch(() => {
        if (!cancelled) onStatusChange("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [refreshQuery, onStatusChange]);

  if (!sealedQuery) return null;

  return (
    <LiveQueryRunner
      sealedQuery={sealedQuery}
      refreshQuery={refreshQuery}
      onStatusChange={onStatusChange}
      onRowsChanged={onRowsChanged}
    />
  );
}
