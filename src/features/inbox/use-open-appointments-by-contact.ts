import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  OPEN_APPOINTMENT_STATUSES,
  pickAttendanceAppointment,
} from "./appointment-outcome";

export type OpenAppointmentRef = {
  id: string;
  starts_at: string;
};

export function useOpenAppointmentsByContact(contactIds: string[]) {
  const qc = useQueryClient();
  const key = [...contactIds].sort().join(",");

  const q = useQuery({
    queryKey: ["open-appointments-by-contact", key],
    enabled: contactIds.length > 0,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("id,contact_id,starts_at,status")
        .in("contact_id", contactIds)
        .in("status", [...OPEN_APPOINTMENT_STATUSES])
        .order("starts_at", { ascending: true });
      if (error) throw error;

      const byContact = new Map<string, Array<{ id: string; starts_at: string; status: string }>>();
      for (const row of data ?? []) {
        const r = row as { id: string; contact_id: string | null; starts_at: string; status: string };
        if (!r.contact_id) continue;
        const list = byContact.get(r.contact_id) ?? [];
        list.push({ id: r.id, starts_at: r.starts_at, status: r.status });
        byContact.set(r.contact_id, list);
      }

      const picked: Record<string, OpenAppointmentRef> = {};
      for (const [contactId, list] of byContact) {
        const appt = pickAttendanceAppointment(list);
        if (appt) picked[contactId] = { id: appt.id, starts_at: appt.starts_at };
      }
      return picked;
    },
  });

  React.useEffect(() => {
    const onCreated = () => {
      void qc.invalidateQueries({ queryKey: ["open-appointments-by-contact"] });
    };
    window.addEventListener("zf:appointment-created", onCreated);
    return () => window.removeEventListener("zf:appointment-created", onCreated);
  }, [qc]);

  return q.data ?? {};
}
