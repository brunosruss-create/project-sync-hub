import * as React from "react";
import {
  X,
  Check,
  CalendarDays,
  Clock,
  User,
  MessageCircle,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { textIncludes, type ContactCard } from "./data";
import { formatDuration, mapServiceRow, type Service } from "@/features/services/data";
import { useServicePrice } from "@/features/services/use-service-price";
import {
  toDateInput,
  fromDateTimeInput,
  formatDateBR,
  formatHM,
  parseDateBR,
  timeSlots,
  type Appointment,
} from "@/features/schedule/data";
import { zonedLocalToUtc } from "@/features/schedule/tz";
import { useProfile } from "@/hooks/use-profile";
import { effectiveHours, describeHours } from "@/lib/working-hours";
import {
  computeSlotStates,
  dayWindowUtc,
  isSlotBlocked,
  type BusyAppointment,
} from "@/lib/appointment-availability";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { listProfessionals } from "@/lib/professionals.functions";
import { notifyAppointmentChange } from "@/lib/appointments.functions";
import { moveContactToScheduled } from "@/lib/kanban-scheduled";
import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47, parseUiLocale } from "@/i18n/locales";
import { PhoneNumberField } from "@/components/phone-number-field";
import { parseBusinessCountry } from "@/lib/business-country";
import { isValidPhone, toE164 } from "@/lib/phone";

interface Props {
  /** Quando ausente, o modal mostra um picker de contato (uso pela Agenda). */
  contact?: ContactCard | null;
  open: boolean;
  onClose: () => void;
  preselectedServiceIds?: string[];
  /** Modo edição: pré-preenche com dados do agendamento existente. */
  initial?: Appointment | null;
  /** Pré-preenche data/hora/profissional ao criar a partir de clique em célula da agenda. */
  preset?: { starts_at?: Date; professional_id?: string };
  onScheduled?: (info: { startsAt: Date; serviceIds: string[] }) => void;
  /** Disparado após criar OU editar OU cancelar com sucesso. */
  onSubmitted?: () => void;
}

const SLOTS: string[] = timeSlots(15);

async function releaseKanbanAfterLostAppointment(contactId: string | null | undefined) {
  if (!contactId) return;
  const nowMinus1h = new Date(Date.now() - 3600_000).toISOString();
  const { data } = await supabase
    .from("appointments")
    .select("id")
    .eq("contact_id", contactId)
    .gte("starts_at", nowMinus1h)
    .not("status", "in", "(cancelled,completed,no_show)")
    .limit(1);
  if ((data ?? []).length > 0) return;
  await supabase.from("contacts").update({ kanban_column: "in_progress" }).eq("id", contactId);
}

export function ScheduleModal({
  contact,
  open,
  onClose,
  preselectedServiceIds,
  initial,
  preset,
  onScheduled,
  onSubmitted,
}: Props) {
  const { t, country: workspaceCountry } = useLocale();
  const { format: formatPrice } = useServicePrice();
  const { user } = useAuth();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const profileQ = useProfile();
  const tz =
    ((profileQ.data as unknown as { business_timezone?: string } | null)?.business_timezone as
      string | undefined) || "America/Sao_Paulo";
  const notifyChangeFn = useServerFn(notifyAppointmentChange);

  const showContactPicker = !contact;

  const [services, setServices] = React.useState<Service[]>([]);

  // Carrega serviços reais do banco. Sem fallback para SEED — se o usuário
  // apagou os serviços, o modal precisa refletir o catálogo real (vazio).
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("services")
        .select(
          "id,name,description,price_cents,duration_minutes,buffer_minutes,color,status,kind,created_at",
        )
        .eq("status", "active")
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (error) {
        console.warn("[schedule-modal] services fetch:", error.message);
        setServices([]);
        return;
      }
      setServices((data ?? []).map((s: any) => mapServiceRow(s)));
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Contact picker (quando aberto pela agenda sem contato fixo)
  const [contactList, setContactList] = React.useState<
    Array<{ id: string; name: string; phone: string }>
  >([]);
  const [contactQuery, setContactQuery] = React.useState("");
  const [pickedContactId, setPickedContactId] = React.useState<string>("");
  const [showAddContact, setShowAddContact] = React.useState(false);
  const [newContactName, setNewContactName] = React.useState("");
  const [newContactPhone, setNewContactPhone] = React.useState("");
  const [newContactPhoneCountry, setNewContactPhoneCountry] = React.useState("BR");

  React.useEffect(() => {
    if (!open || !showContactPicker) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("contacts").select("id,name,phone").order("name");
      if (cancelled) return;
      setContactList((data ?? []) as any);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, showContactPicker]);

  const pickedContact = React.useMemo(() => {
    if (contact) return { id: contact.id, name: contact.name, phone: contact.phone };
    if (!pickedContactId) return null;
    return contactList.find((c) => c.id === pickedContactId) ?? null;
  }, [contact, contactList, pickedContactId]);

  const filteredContacts = React.useMemo(() => {
    if (!contactQuery) return contactList.slice(0, 6);
    const q = contactQuery.toLowerCase();
    return contactList
      .filter((c) => textIncludes(c.name, q) || textIncludes(c.phone, q))
      .slice(0, 8);
  }, [contactQuery, contactList]);

  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [date, setDate] = React.useState<string>(toDateInput(new Date()));
  const [time, setTime] = React.useState<string>("09:00");
  const fetchProfessionals = useServerFn(listProfessionals);
  const profQ = useQuery({
    queryKey: ["professionals"],
    queryFn: () => fetchProfessionals(),
    enabled: open,
    staleTime: 30_000,
  });
  const professionals = React.useMemo(() => profQ.data ?? [], [profQ.data]);
  const [professionalId, setProfessionalId] = React.useState<string>("");
  // Lido pelo reset abaixo sem virar dependência dele: um refetch da lista não
  // pode reescrever o profissional que o usuário já escolheu.
  const professionalsRef = React.useRef(professionals);
  professionalsRef.current = professionals;
  // Rede de segurança para quando a lista chega DEPOIS da abertura do modal.
  React.useEffect(() => {
    if (!professionalId && professionals.length > 0) setProfessionalId(professionals[0].id);
  }, [professionals, professionalId]);
  const [notes, setNotes] = React.useState("");
  const [notifyWa, setNotifyWa] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [dateInput, setDateInput] = React.useState<string>(formatDateBR(toDateInput(new Date())));
  const [dateError, setDateError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<BusyAppointment[]>([]);
  const [calendarOpen, setCalendarOpen] = React.useState(false);

  // Chaves primitivas do prefill. `preset`/`preselectedServiceIds` chegam como
  // literais inline, ou seja, referência nova a cada render do pai — usá-los
  // direto na lista de dependências re-disparava o reset abaixo sempre que a
  // Agenda ou o Inbox renderizavam (realtime, refetch), zerando o profissional
  // escolhido no meio do preenchimento. O <select> continuava exibindo o
  // primeiro nome da lista, então a tela mentia: parecia haver um profissional
  // selecionado quando o estado era "", e nenhum horário aparecia como ocupado.
  const presetStartsMs = preset?.starts_at?.getTime() ?? null;
  const presetProId = preset?.professional_id ?? null;
  const presetServiceKey = (preselectedServiceIds ?? []).join(",");
  const initialId = initial?.id ?? null;

  // Reset / prefill ao abrir
  React.useEffect(() => {
    if (!open) return;
    setSubmitting(false);
    setDateError(null);
    setNewContactName("");
    setNewContactPhone("");
    setNewContactPhoneCountry(parseBusinessCountry(workspaceCountry));
    setShowAddContact(false);

    if (initial) {
      const iso = toDateInput(initial.starts_at);
      setDate(iso);
      setDateInput(formatDateBR(iso));
      setTime(formatHM(initial.starts_at));
      setProfessionalId(initial.professional_id || "");
      setNotes(initial.notes || "");
      setNotifyWa(!!initial.notify_whatsapp);
      setContactQuery("");
      setPickedContactId(initial.contact_id || "");
    } else {
      const baseDate = preset?.starts_at ?? new Date();
      const iso = toDateInput(baseDate);
      setDate(iso);
      setDateInput(formatDateBR(iso));
      if (preset?.starts_at) {
        const h = String(baseDate.getHours()).padStart(2, "0");
        const m = String(Math.floor(baseDate.getMinutes() / 15) * 15).padStart(2, "0");
        setTime(`${h}:${m}`);
      } else {
        setTime("09:00");
      }
      // Já cai no primeiro profissional aqui. Deixar "" e esperar o efeito de
      // cima resolver não funciona: os dois rodam no mesmo commit, este roda por
      // último, e o valor renderizado não muda — o efeito de cima nunca redispara
      // e o modal trava sem profissional, mostrando o primeiro nome no <select>
      // como se houvesse um escolhido (nenhum horário aparecia ocupado).
      setProfessionalId(preset?.professional_id || professionalsRef.current[0]?.id || "");
      setNotes("");
      setNotifyWa(true);
      setContactQuery("");
      setPickedContactId("");
      setSelected(new Set(preselectedServiceIds ?? []));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps primitivas de propósito; ver comentário acima
  }, [open, initialId, presetStartsMs, presetProId, presetServiceKey]);

  // Em modo edição: carrega serviços vinculados via appointment_services.
  React.useEffect(() => {
    if (!open || !initial?.id) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("appointment_services")
        .select("service_id")
        .eq("appointment_id", initial.id);
      if (cancelled) return;
      const ids = (data ?? []).map((r: any) => r.service_id).filter(Boolean);
      if (ids.length > 0) setSelected(new Set(ids));
      else if (initial.service_id) setSelected(new Set([initial.service_id]));
    })();
    return () => {
      cancelled = true;
    };
  }, [open, initial?.id, initial?.service_id]);

  React.useEffect(() => {
    if (!open || !user?.id || !date) return;
    // Janela do dia no fuso do NEGÓCIO, não no do navegador. O filtro cruza
    // starts_at/ends_at para não perder o atendimento que atravessa a meia-noite.
    const { from, to } = dayWindowUtc(date, tz);
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase
        .from("appointments")
        .select("id, starts_at, ends_at, professional_id, status")
        .eq("owner_user_id", workspaceOwnerId)
        .lt("starts_at", to.toISOString())
        .gt("ends_at", from.toISOString())
        .neq("status", "cancelled");
      if (cancelled) return;
      if (error) {
        console.warn("[schedule-modal] busy fetch:", error.message);
        setBusy([]);
        return;
      }
      setBusy((data ?? []) as BusyAppointment[]);
    };
    load();
    const ch = supabase
      .channel(`schedule-modal-busy-${date}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments" }, () => load())
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [open, user?.id, date, tz, workspaceOwnerId]);

  const selectedServices = services.filter((s) => selected.has(s.id));
  const totalMin = selectedServices.reduce((a, s) => a + s.duration_minutes, 0);
  const totalCents = selectedServices.reduce((a, s) => a + s.price_cents, 0);
  const blockMin = Math.max(totalMin, 30);
  // Maior buffer entre os serviços selecionados — infla a janela de conflito
  // pra não deixar escolher um horário dentro do intervalo de limpeza/preparo.
  const bufferMin = selectedServices.reduce((a, s) => Math.max(a, s.buffer_minutes ?? 0), 0);

  // Jornada efetiva do profissional escolhido (própria ou herdada do negócio).
  // Aqui só ALERTA — encaixe fora do horário é decisão do humano; quem bloqueia
  // de verdade é o servidor, e só no caminho da IA.
  const proHours = React.useMemo(() => {
    const pro = professionals.find((p) => p.id === professionalId);
    const biz = (profileQ.data as { business_hours?: unknown } | null)?.business_hours;
    return effectiveHours(pro?.working_hours, biz as never);
  }, [professionals, professionalId, profileQ.data]);

  const slotState = React.useMemo(
    () =>
      computeSlotStates({
        slots: SLOTS,
        dateIso: date,
        tz,
        professionalId,
        blockMin,
        bufferMin,
        busy,
        ignoreId: initial?.id ?? null,
        hours: proHours,
      }),
    [busy, professionalId, date, blockMin, bufferMin, initial?.id, proHours, tz],
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const previewMessage = React.useMemo(() => {
    const dt = fromDateTimeInput(date, time);
    const dateStr = dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    const list = selectedServices.map((s) => s.name).join(", ") || "—";
    const firstName = (pickedContact?.name ?? "cliente").split(" ")[0];
    return `Olá ${firstName}! Seu agendamento foi confirmado para ${dateStr} às ${time}. Serviços: ${list}. Até lá! 👋`;
  }, [date, time, selectedServices, pickedContact]);

  const currentSlotState = slotState.get(time);
  const slotUnavailable = isSlotBlocked(currentSlotState);
  // Fora da jornada NÃO entra em `slotUnavailable` de propósito: encaixe manual
  // continua permitido, só sinalizado.
  const outsideHours = !!currentSlotState?.outside;
  const canSubmit =
    selectedServices.length > 0 &&
    !!date &&
    !!time &&
    !!professionalId &&
    (!!pickedContact ||
      (showAddContact &&
        !!newContactName.trim() &&
        (!newContactPhone.trim() || isValidPhone(newContactPhone, newContactPhoneCountry)))) &&
    !submitting &&
    !dateError &&
    !slotUnavailable;

  const ensureContact = async (): Promise<{ id: string; name: string; phone: string } | null> => {
    if (pickedContact) return pickedContact;
    if (showAddContact && newContactName.trim()) {
      const phoneE164 =
        (toE164(newContactPhone, newContactPhoneCountry) ?? newContactPhone.trim()) || null;
      const { data, error } = await supabase
        .from("contacts")
        .insert({
          owner_user_id: workspaceOwnerId,
          name: newContactName.trim(),
          phone: phoneE164,
          kanban_column: "scheduled",
        })
        .select("id,name,phone")
        .single();
      if (error || !data) {
        toast.error(
          t("inbox.createContactFailDetail", { error: error?.message ?? t("inbox.unknownError") }),
        );
        return null;
      }
      return data as any;
    }
    return null;
  };

  const submit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);

    if (!user?.id) {
      toast.error(t("inbox.sessionExpiredLogin"));
      setSubmitting(false);
      return;
    }

    const ctc = await ensureContact();
    if (!ctc) {
      setSubmitting(false);
      return;
    }

    const localStart = fromDateTimeInput(date, time);
    const localEnd = new Date(localStart.getTime() + Math.max(totalMin, 30) * 60_000);
    const startsAtUtc = zonedLocalToUtc(localStart, tz);
    const endsAtUtc = zonedLocalToUtc(localEnd, tz);
    const dateStr = localStart.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    const sysContent = `Agendado para ${dateStr} às ${time} — ${selectedServices.map((s) => s.name).join(", ")}`;

    const bufferMs = bufferMin * 60_000;
    let conflictQ = supabase
      .from("appointments")
      .select("id, starts_at, ends_at")
      .eq("owner_user_id", workspaceOwnerId)
      .eq("professional_id", professionalId)
      .neq("status", "cancelled")
      .lt("starts_at", new Date(endsAtUtc.getTime() + bufferMs).toISOString())
      .gt("ends_at", new Date(startsAtUtc.getTime() - bufferMs).toISOString());
    if (initial?.id) conflictQ = conflictQ.neq("id", initial.id);
    const { data: conflictRows } = await conflictQ;
    if (conflictRows && conflictRows.length > 0) {
      toast.error(t("inbox.slotTaken"));
      setSubmitting(false);
      return;
    }

    const selectedIds = selectedServices.map((s) => s.id);
    if (selectedIds.length) {
      const { data: existing } = await supabase.from("services").select("id").in("id", selectedIds);
      const existingIds = new Set((existing ?? []).map((r: any) => r.id));
      const missing = selectedIds.filter((id) => !existingIds.has(id));
      if (missing.length) {
        toast.error(t("inbox.registerServicesFirst"));
        setSubmitting(false);
        return;
      }
    }

    let apptId: string;
    let previousStartsAtUtcIso: string | null = null;

    if (initial?.id) {
      previousStartsAtUtcIso = zonedLocalToUtc(initial.starts_at, tz).toISOString();
      const { error: updErr } = await supabase
        .from("appointments")
        .update({
          contact_id: ctc.id,
          professional_id: professionalId,
          service_id: selectedServices[0]?.id ?? null,
          starts_at: startsAtUtc.toISOString(),
          ends_at: endsAtUtc.toISOString(),
          notes,
          notify_whatsapp: notifyWa,
        })
        .eq("id", initial.id);
      if (updErr) {
        console.error("[schedule-modal] update falhou:", updErr);
        toast.error(t("inbox.updateFailDetail", { error: updErr.message }));
        setSubmitting(false);
        return;
      }
      apptId = initial.id;

      await supabase.from("appointment_services").delete().eq("appointment_id", apptId);
      if (selectedServices.length) {
        await supabase.from("appointment_services").insert(
          selectedServices.map((s) => ({
            appointment_id: apptId,
            owner_user_id: workspaceOwnerId,
            service_id: s.id,
            price_cents: s.price_cents,
            duration_minutes: s.duration_minutes,
          })),
        );
      }
    } else {
      const { data: appt, error: apptErr } = await supabase
        .from("appointments")
        .insert({
          owner_user_id: workspaceOwnerId,
          contact_id: ctc.id,
          professional_id: professionalId,
          service_id: selectedServices[0]?.id ?? null,
          starts_at: startsAtUtc.toISOString(),
          ends_at: endsAtUtc.toISOString(),
          status: "scheduled",
          notes,
          notify_whatsapp: notifyWa,
        })
        .select("id")
        .single();
      if (apptErr || !appt) {
        console.error("[schedule-modal] erro ao criar appointment:", apptErr);
        toast.error(
          t("inbox.scheduleCreateFailDetail", {
            error: apptErr?.message ?? t("inbox.unknownError"),
          }),
        );
        setSubmitting(false);
        return;
      }
      apptId = appt.id;

      if (selectedServices.length) {
        const { error: svcErr } = await supabase.from("appointment_services").insert(
          selectedServices.map((s) => ({
            appointment_id: apptId,
            owner_user_id: workspaceOwnerId,
            service_id: s.id,
            price_cents: s.price_cents,
            duration_minutes: s.duration_minutes,
          })),
        );
        if (svcErr) {
          console.error("[schedule-modal] services snapshot falhou:", svcErr);
          await supabase.from("appointments").delete().eq("id", apptId);
          toast.error(t("inbox.saveServicesFailDetail", { error: svcErr.message }));
          setSubmitting(false);
          return;
        }
      }

      await supabase.from("messages").insert({
        owner_user_id: workspaceOwnerId,
        contact_id: ctc.id,
        direction: "system",
        content: sysContent,
        message_type: "system",
        status: "sent",
        sent_by: user?.id ?? null,
      });
    }

    await moveContactToScheduled(ctc.id);

    const kind: "created" | "rescheduled" = initial?.id
      ? previousStartsAtUtcIso && previousStartsAtUtcIso !== startsAtUtc.toISOString()
        ? "rescheduled"
        : "created"
      : "created";
    const shouldNotify = !initial?.id || kind === "rescheduled";
    if (shouldNotify) {
      void notifyChangeFn({
        data: {
          appointmentId: apptId,
          kind,
          ...(kind === "rescheduled" && previousStartsAtUtcIso
            ? { previousStartsAt: previousStartsAtUtcIso }
            : {}),
        },
      }).catch((e) => console.warn("[schedule-modal] notify falhou:", e));
    }

    toast.success(
      initial?.id
        ? t("inbox.appointmentUpdated", { date: dateStr, time })
        : t("inbox.appointmentCreated", { date: dateStr, time }),
    );
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("zf:appointment-created", {
          detail: {
            id: apptId,
            contact_id: ctc.id,
            professional_id: professionalId,
            service_id: selectedServices[0]?.id ?? null,
            starts_at: startsAtUtc.toISOString(),
            ends_at: endsAtUtc.toISOString(),
            status: "scheduled",
            notes,
            notify_whatsapp: notifyWa,
          },
        }),
      );
    }
    onScheduled?.({ startsAt: localStart, serviceIds: selectedServices.map((s) => s.id) });
    onSubmitted?.();
    onClose();
  };

  const handleCancelAppointment = async () => {
    if (!initial?.id) return;
    if (!confirm(t("inbox.cancelAppointmentConfirm"))) return;
    setSubmitting(true);
    const { error } = await supabase
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", initial.id);
    if (error) {
      toast.error(t("inbox.cancelFailDetail", { error: error.message }));
      setSubmitting(false);
      return;
    }
    void notifyChangeFn({ data: { appointmentId: initial.id, kind: "cancelled" } }).catch((e) =>
      console.warn("[schedule-modal] notify cancel falhou:", e),
    );
    await releaseKanbanAfterLostAppointment(initial.contact_id || contact?.id);
    toast.success(t("inbox.scheduleCancelled"));
    onSubmitted?.();
    onClose();
  };

  const handleDeleteAppointment = async () => {
    if (!initial?.id) return;
    if (!confirm(t("inbox.deleteAppointmentConfirm"))) return;
    setSubmitting(true);
    await supabase.from("appointment_services").delete().eq("appointment_id", initial.id);
    const { error } = await supabase.from("appointments").delete().eq("id", initial.id);
    if (error) {
      toast.error(t("inbox.deleteFailDetail", { error: error.message }));
      setSubmitting(false);
      return;
    }
    await releaseKanbanAfterLostAppointment(initial.contact_id || contact?.id);
    toast.success(t("inbox.appointmentDeleted"));
    onSubmitted?.();
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("inbox.bookAria")}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        zIndex: 70,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        animation: "fadeSlideIn 150ms ease-out",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 480,
          maxHeight: "90vh",
          background: "var(--bg-surface)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-modal)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.5)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between"
          style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}
        >
          <div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                display: "flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <CalendarDays size={12} aria-hidden />
              {initial ? t("inbox.editAppointment") : t("schedule.newAppointment")}
            </div>
            <div
              style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", marginTop: 2 }}
            >
              {contact?.name ?? pickedContact?.name ?? t("inbox.pickContact")}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex items-center justify-center"
            style={{
              width: 30,
              height: 30,
              borderRadius: "var(--radius-pill)",
              color: "var(--text-muted)",
              background: "transparent",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div
          className="flex-1 overflow-y-auto"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 16 }}
        >
          {/* Contact picker (somente quando aberto sem contato fixo, ex: agenda) */}
          {showContactPicker && (
            <FieldGroup label={t("inbox.contactLabel")} icon={<User size={12} />}>
              {!showAddContact ? (
                <div style={{ position: "relative" }}>
                  <input
                    value={contactQuery || pickedContact?.name || ""}
                    onChange={(e) => {
                      setContactQuery(e.target.value);
                      setPickedContactId("");
                    }}
                    placeholder={t("inbox.searchNamePhone")}
                    style={inputStyle}
                  />
                  {contactQuery && !pickedContactId && (
                    <div
                      style={{
                        position: "absolute",
                        top: 38,
                        left: 0,
                        right: 0,
                        zIndex: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "var(--radius-control)",
                        maxHeight: 200,
                        overflow: "auto",
                        boxShadow: "0 10px 30px rgba(0,0,0,0.18)",
                      }}
                    >
                      {filteredContacts.length === 0 ? (
                        <div style={{ padding: 10, fontSize: 12, color: "var(--text-muted)" }}>
                          {t("inbox.noContactFound")}
                        </div>
                      ) : (
                        filteredContacts.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setPickedContactId(c.id);
                              setContactQuery(c.name);
                            }}
                            className="flex flex-col items-start w-full"
                            style={{
                              gap: 2,
                              padding: "8px 10px",
                              background: "transparent",
                              textAlign: "left",
                              border: "none",
                              cursor: "pointer",
                            }}
                          >
                            <span style={{ fontSize: 13, color: "var(--text-primary)" }}>
                              {c.name}
                            </span>
                            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                              {c.phone}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAddContact(true)}
                    style={{
                      marginTop: 6,
                      fontSize: 11,
                      color: "var(--brand-400)",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    {t("inbox.addNewContact")}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col" style={{ gap: 6 }}>
                  <input
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    placeholder={t("inbox.formName")}
                    style={inputStyle}
                  />
                  <PhoneNumberField
                    phoneCountry={newContactPhoneCountry}
                    onPhoneCountryChange={setNewContactPhoneCountry}
                    value={newContactPhone}
                    onChange={setNewContactPhone}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAddContact(false)}
                    style={{
                      fontSize: 11,
                      color: "var(--text-muted)",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                      padding: 0,
                      alignSelf: "flex-start",
                    }}
                  >
                    {t("inbox.searchExisting")}
                  </button>
                </div>
              )}
            </FieldGroup>
          )}

          {/* Services */}
          <FieldGroup
            label={t("inbox.tabServices")}
            hint={t("inbox.selectedHint", {
              n: selectedServices.length,
              duration: formatDuration(totalMin),
              price: formatPrice(totalCents),
            })}
          >
            {services.length === 0 ? (
              <div
                style={{
                  padding: "12px 10px",
                  borderRadius: "var(--radius-control)",
                  border: "1px dashed var(--border-strong)",
                  background: "var(--bg-base)",
                  fontSize: 12,
                  color: "var(--text-muted)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  alignItems: "flex-start",
                }}
              >
                <span>{t("inbox.noActiveCatalog")}</span>
                <Link
                  to="/services"
                  onClick={onClose}
                  style={{ color: "var(--brand-400)", fontWeight: 500, fontSize: 12 }}
                >
                  {t("inbox.addService")}
                </Link>
              </div>
            ) : (
              <div className="flex flex-col" style={{ gap: 6, maxHeight: 200, overflowY: "auto" }}>
                {services.map((s) => {
                  const on = selected.has(s.id);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => toggle(s.id)}
                      className="flex items-center w-full"
                      style={{
                        gap: 10,
                        padding: "8px 10px",
                        borderRadius: "var(--radius-control)",
                        border: on
                          ? "1px solid color-mix(in oklab, var(--brand-400) 60%, transparent)"
                          : "1px solid var(--border)",
                        background: on
                          ? "color-mix(in oklab, var(--brand-400) 10%, var(--bg-surface))"
                          : "var(--bg-base)",
                        textAlign: "left",
                      }}
                    >
                      <span
                        className="inline-flex items-center justify-center shrink-0"
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: "var(--radius-sm)",
                          border: "1.5px solid",
                          borderColor: on ? "var(--brand-400)" : "var(--border-strong)",
                          background: on ? "var(--brand-400)" : "transparent",
                          color: "#fff",
                        }}
                      >
                        {on && <Check size={10} />}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center" style={{ gap: 6 }}>
                          <div
                            style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}
                          >
                            {s.name}
                          </div>
                          {s.kind === "consultation" && (
                            <span
                              style={{ fontSize: 10, fontWeight: 600, color: "var(--brand-400)" }}
                            >
                              {t("inbox.consultation")}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {formatDuration(s.duration_minutes)}
                        </div>
                      </div>
                      <div
                        className="font-mono"
                        style={{ fontSize: 12, color: "var(--text-primary)" }}
                      >
                        {formatPrice(s.price_cents, s.kind)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </FieldGroup>

          {/* Date */}
          <FieldGroup label={t("inbox.dateLabel")} icon={<CalendarDays size={12} />}>
            <div style={{ position: "relative" }}>
              <input
                type="text"
                inputMode="numeric"
                placeholder={t("inbox.datePlaceholder")}
                value={dateInput}
                onChange={(e) => {
                  let v = e.target.value.replace(/[^\d/]/g, "");
                  const digits = v.replace(/\D/g, "").slice(0, 8);
                  if (digits.length >= 5)
                    v = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
                  else if (digits.length >= 3) v = `${digits.slice(0, 2)}/${digits.slice(2)}`;
                  else v = digits;
                  setDateInput(v);
                  const iso = parseDateBR(v);
                  if (iso) {
                    setDate(iso);
                    setDateError(null);
                  } else if (v.length === 10) {
                    setDateError(t("inbox.invalidDateInline"));
                  } else {
                    setDateError(null);
                  }
                }}
                style={{
                  ...inputStyle,
                  paddingRight: 36,
                  borderColor: dateError ? "var(--danger, #EF4444)" : "var(--border-strong)",
                }}
              />
              <button
                type="button"
                aria-label={t("inbox.openCalendar")}
                onClick={() => setCalendarOpen((v) => !v)}
                style={{
                  position: "absolute",
                  right: 4,
                  top: 4,
                  width: 26,
                  height: 26,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: "var(--radius-sm)",
                  border: "none",
                  background: "transparent",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                <CalendarDays size={14} />
              </button>
              {calendarOpen && (
                <MiniCalendar
                  valueIso={date}
                  onSelect={(iso) => {
                    setDate(iso);
                    setDateInput(formatDateBR(iso));
                    setDateError(null);
                    setCalendarOpen(false);
                  }}
                  onClose={() => setCalendarOpen(false)}
                />
              )}
            </div>
            {dateError && (
              <span style={{ fontSize: 11, color: "var(--danger, #EF4444)" }}>{dateError}</span>
            )}
          </FieldGroup>

          {/* Time slots */}
          <FieldGroup
            label={t("inbox.timeLabel")}
            icon={<Clock size={12} />}
            hint={
              busy.filter((b) => b.professional_id === professionalId).length > 0
                ? t("inbox.busyStrikethrough")
                : undefined
            }
          >
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(6, 1fr)",
                gap: 4,
                maxHeight: 180,
                overflowY: "auto",
              }}
            >
              {SLOTS.map((slot) => {
                const on = slot === time;
                const st = slotState.get(slot);
                const disabled = isSlotBlocked(st);
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => !disabled && setTime(slot)}
                    disabled={disabled}
                    title={st?.busy ? t("inbox.busy") : st?.past ? t("inbox.pastSlot") : undefined}
                    style={{
                      height: 28,
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid",
                      borderColor: on ? "var(--brand-400)" : "var(--border)",
                      background: on
                        ? "color-mix(in oklab, var(--brand-400) 18%, var(--bg-surface))"
                        : disabled
                          ? "var(--bg-overlay)"
                          : "var(--bg-base)",
                      color: on
                        ? "var(--brand-400)"
                        : disabled
                          ? "var(--text-muted)"
                          : "var(--text-primary)",
                      fontSize: 11,
                      fontWeight: on ? 600 : 500,
                      fontFamily: "ui-monospace, monospace",
                      textDecoration: disabled ? "line-through" : "none",
                      cursor: disabled ? "not-allowed" : "pointer",
                      opacity: disabled ? 0.6 : 1,
                    }}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </FieldGroup>

          {/* Agent */}
          <FieldGroup label={t("inbox.professional")} icon={<User size={12} />}>
            <select
              value={professionalId}
              onChange={(e) => setProfessionalId(e.target.value)}
              style={inputStyle}
            >
              {professionals.length === 0 ? (
                <option value="">{t("inbox.noProfessionals")}</option>
              ) : (
                professionals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              )}
            </select>
          </FieldGroup>

          {/* Notes */}
          <FieldGroup label={t("inbox.notesLabel")}>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder={t("inbox.notesPlaceholder")}
              style={{ ...inputStyle, resize: "vertical", lineHeight: 1.4, fontFamily: "inherit" }}
            />
          </FieldGroup>

          {/* Notify WA */}
          <div className="flex flex-col" style={{ gap: 8 }}>
            <label
              className="flex items-center"
              style={{ gap: 8, cursor: "pointer", fontSize: 13, color: "var(--text-primary)" }}
            >
              <input
                type="checkbox"
                checked={notifyWa}
                onChange={(e) => setNotifyWa(e.target.checked)}
              />
              <MessageCircle size={14} style={{ color: "var(--brand-400)" }} />
              {t("inbox.notifyWhatsApp")}
            </label>
            {notifyWa && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-control)",
                  padding: 10,
                  lineHeight: 1.5,
                  whiteSpace: "pre-wrap",
                }}
              >
                {previewMessage}
              </div>
            )}
          </div>
        </div>

        {/* Aviso de encaixe: fora da jornada do profissional, mas permitido. */}
        {outsideHours && !slotUnavailable && (
          <div
            style={{
              margin: "0 12px",
              padding: "8px 10px",
              borderRadius: "var(--radius-card)",
              fontSize: 12,
              border: "1px solid color-mix(in oklab, #F59E0B 40%, transparent)",
              background: "color-mix(in oklab, #F59E0B 12%, transparent)",
              color: "var(--text-primary)",
            }}
          >
            <AlertTriangle
              size={12}
              aria-hidden
              style={{ display: "inline", verticalAlign: "-1px", marginRight: 5, color: "#F59E0B" }}
            />
            {t("inbox.outsideHours")}{" "}
            <strong>
              {professionals.find((p) => p.id === professionalId)?.name ??
                t("inbox.professionalFallback")}
            </strong>
            {t("inbox.outsideHoursNote", {
              hours: describeHours(proHours)
                ? t("inbox.hoursWrap", { hours: describeHours(proHours) })
                : "",
            })}
          </div>
        )}

        {/* Footer */}
        <div
          className="flex items-center justify-between"
          style={{ gap: 8, padding: 12, borderTop: "1px solid var(--border)" }}
        >
          <div className="flex items-center" style={{ gap: 6 }}>
            {initial && (
              <>
                <button
                  type="button"
                  onClick={handleCancelAppointment}
                  disabled={submitting}
                  style={{
                    height: 34,
                    padding: "0 10px",
                    borderRadius: "var(--radius-control)",
                    border: "1px solid var(--border-strong)",
                    background: "transparent",
                    color: "var(--text-muted)",
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                >
                  {t("inbox.cancelAppointment")}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAppointment}
                  disabled={submitting}
                  aria-label={t("common.delete")}
                  className="inline-flex items-center justify-center"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid var(--border-strong)",
                    background: "transparent",
                    color: "var(--danger, #EF4444)",
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
          <div className="flex items-center" style={{ gap: 8 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 34,
                padding: "0 14px",
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--border-strong)",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              {t("common.close")}
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!canSubmit}
              className="inline-flex items-center"
              style={{
                gap: 6,
                height: 34,
                padding: "0 14px",
                borderRadius: "var(--radius-control)",
                border: "none",
                background: "var(--brand-400)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                opacity: canSubmit ? 1 : 0.5,
                cursor: canSubmit ? "pointer" : "not-allowed",
                justifyContent: "center",
              }}
            >
              <CalendarDays size={14} aria-hidden />
              {initial ? t("common.save") : t("inbox.confirmAppointment")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 34,
  padding: "0 10px",
  background: "var(--bg-base)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-control)",
  color: "var(--text-primary)",
  fontSize: 13,
  outline: "none",
};

function FieldGroup({
  label,
  hint,
  icon,
  children,
}: {
  label: string;
  hint?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col" style={{ gap: 6 }}>
      <div className="flex items-center justify-between">
        <span
          className="inline-flex items-center"
          style={{
            gap: 4,
            fontSize: 11,
            color: "var(--text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          {icon}
          {label}
        </span>
        {hint && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function MiniCalendar({
  valueIso,
  onSelect,
  onClose,
}: {
  valueIso: string;
  onSelect: (iso: string) => void;
  onClose: () => void;
}) {
  const { locale } = useLocale();
  const ref = React.useRef<HTMLDivElement>(null);
  const initial = React.useMemo(() => {
    const m = valueIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(parseInt(m[1]), parseInt(m[2]) - 1, parseInt(m[3]));
    return new Date();
  }, [valueIso]);
  const [view, setView] = React.useState<{ y: number; m: number }>({
    y: initial.getFullYear(),
    m: initial.getMonth(),
  });

  React.useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const first = new Date(view.y, view.m, 1);
  const startDow = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const cells: Array<number | null> = [];
  for (let i = 0; i < startDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = new Date(view.y, view.m, 1).toLocaleDateString(
    localeToBcp47(parseUiLocale(locale)),
    {
      month: "long",
      year: "numeric",
    },
  );
  const dows = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const d = new Date(2026, 5, 1 + i); // Monday-first week in June 2026
    return d.toLocaleDateString(localeToBcp47(parseUiLocale(locale)), { weekday: "narrow" });
  });

  const navMonth = (delta: number) => {
    setView((v) => {
      const nm = v.m + delta;
      const ny = v.y + Math.floor(nm / 12);
      const nmm = ((nm % 12) + 12) % 12;
      return { y: ny, m: nmm };
    });
  };

  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: 40,
        right: 0,
        zIndex: 80,
        background: "var(--bg-surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-card)",
        boxShadow: "0 12px 30px rgba(0,0,0,0.4)",
        padding: 10,
        width: 240,
      }}
    >
      <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
        <button
          type="button"
          onClick={() => navMonth(-1)}
          style={{
            width: 24,
            height: 24,
            borderRadius: "var(--radius-sm)",
            border: "none",
            background: "transparent",
            color: "var(--text-primary)",
            cursor: "pointer",
          }}
        >
          ‹
        </button>
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--text-primary)",
            textTransform: "capitalize",
          }}
        >
          {monthLabel}
        </span>
        <button
          type="button"
          onClick={() => navMonth(1)}
          style={{
            width: 24,
            height: 24,
            borderRadius: "var(--radius-sm)",
            border: "none",
            background: "transparent",
            color: "var(--text-primary)",
            cursor: "pointer",
          }}
        >
          ›
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
        {dows.map((d, i) => (
          <span
            key={i}
            style={{
              fontSize: 10,
              color: "var(--text-muted)",
              textAlign: "center",
              padding: "2px 0",
            }}
          >
            {d}
          </span>
        ))}
        {cells.map((d, i) => {
          if (d === null) return <span key={i} />;
          const iso = `${view.y}-${String(view.m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const isSelected = iso === valueIso;
          const isToday = iso === todayIso;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(iso)}
              style={{
                height: 26,
                borderRadius: "var(--radius-sm)",
                border: isToday ? "1px solid var(--brand-400)" : "1px solid transparent",
                background: isSelected ? "var(--brand-400)" : "transparent",
                color: isSelected ? "#fff" : "var(--text-primary)",
                fontSize: 11,
                fontWeight: isSelected ? 600 : 500,
                cursor: "pointer",
              }}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
