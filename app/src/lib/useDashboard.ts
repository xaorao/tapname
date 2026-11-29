"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./account";

export type Payment = {
  id: number;
  who: string;
  slug: string | null;
  cents: number;
  amount: string;
  token: string;
  time: number;
  body: string | null;
  reply: string | null;
  private: boolean;
  anonymous: boolean;
  hidden: boolean;
};

export type Dashboard = {
  totals: { payments: number; supporters: number; cents: number };
  week: { day: number; cents: number; payments: number }[];
  recent: Payment[];
};

/** The owner's numbers, re-read every few seconds so a new payment shows up without a refresh. */
export function useDashboard(everyMs = 4000) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<Dashboard>("/api/dashboard"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, everyMs);
    return () => clearInterval(t);
  }, [load, everyMs]);
  return { data, error, reload: load };
}
