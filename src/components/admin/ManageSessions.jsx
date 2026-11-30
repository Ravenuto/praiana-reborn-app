import { instructorMatches } from "@/lib/instructorMatch";
import NotesListEditor from "@/components/admin/NotesListEditor";
import { splitNotes } from "@/lib/sessionNotes";
import React, { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, Loader2, Clock, User, Users, ChevronLeft, ChevronRight, CalendarDays, PartyPopper, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { format, addDays, startOfWeek, addMonths, subMonths, startOfMonth, endOfMonth, isSameMonth, isSameDay, endOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import DaySelector, { DAYS } from "@/components/schedule/DaySelector";
import { notifyAllStudents, notifyBookedStudents } from "@/hooks/useNotifications";
import { addManualBooking, removeManualBooking, invalidateManualBookings, placeFromWaitlist } from "@/lib/adminBooking";
import { getCredits } from "@/utils";
import { cancelStudioParticipant } from "@/lib/notifications.functions";
import { isCancelledOccurrence } from "@/lib/studentNotifPrefs";
import { sessionOccursOnDate, invalidateSessionViews } from "@/lib/sessionVisibility";
import { supabase } from "@/integrations/supabase/client";
import { closuresOnDate, closureType } from "@/lib/studioClosures";
import ClosureNotice from "@/components/schedule/ClosureNotice";
import StudioClosureDialog from "@/components/admin/StudioClosureDialog";
import { sessionForDate, recurringEditPatch, occurrenceNotes, occurrenceNotesPatch } from "@/lib/sessionHistory";

const DAY_NAMES = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

// Dialog de confirmação de exclusão para aulas recorrentes
function DeleteRecurringDialog({ session, date, onCancel, onDeleteOne, onDeleteAll }) {
  const [loading, setLoading] = useState(false);
  const doDelete = async (fn) => { setLoading(true); await fn(); setLoading(false); };
  return (
    <Dialog open onOpenChange={() => onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-heading">Excluir aula recorrente</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground mt-2">
          Esta é uma aula da grade semanal. O que você deseja fazer?
        </p>
        <div className="mt-4 space-y-2">
          <Button variant="outline" className="w-full justify-start gap-2 h-auto py-3" disabled={loading}
            onClick={() => doDelete(onDeleteOne)}>
            <div>
              <p className="font-medium text-sm">Somente este dia</p>
              <p className="text-xs text-muted-foreground">Cancela apenas {date}</p>
            </div>
          </Button>
          <Button variant="destructive" className="w-full justify-start gap-2 h-auto py-3" disabled={loading}
            onClick={() => doDelete(onDeleteAll)}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            <div>
              <p className="font-medium text-sm">Excluir este e todos os próximos</p>
              <p className="text-xs opacity-80">Remove o horário da grade permanentemente</p>
            </div>
          </Button>
        </div>
        <Button variant="ghost" className="w-full mt-1" onClick={onCancel} disabled={loading}>Cancelar</Button>
      </DialogContent>
    </Dialog>
  );
}

const emptyForm = {
  class_type_id: "", class_type_name: "", day_of_week: "segunda",
  time: "09:00", instructor: "", max_students: 8, notes: "",
  session_type: "weekly", specific_date: "", override_notes: "", is_free: false,
};

export default function ManageSessions({ instructorFilter = "", canCreate = true, title = "Horários de Aula" }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [editScope, setEditScope] = useState("from");
  const [editFromDate, setEditFromDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null); // session a ser deletada
  const [rosterSession, setRosterSession] = useState(null);
  const [participantMode, setParticipantMode] = useState("registered");
  const [studentId, setStudentId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestType, setGuestType] = useState("experimental");
  const [courtesy, setCourtesy] = useState(false);
  const [rosterBusy, setRosterBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [waitlistRemoveTarget, setWaitlistRemoveTarget] = useState(null);

  const [selectedDate, setSelectedDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [weekAnchor, setWeekAnchor] = useState(new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [closureEditor, setClosureEditor] = useState(null);

  const { data: teachers = [] } = useQuery({
    queryKey: ["teachersList"],
    queryFn: async () => {
      const all = await base44.entities.User.list();
      return all.filter((u) => u.role === "teacher" || u.is_teacher === true);
    },
  });

  const { data: activeStudents = [] } = useQuery({
    queryKey: ["activeStudentsForAttendance"],
    queryFn: () => base44.entities.User.filter({ is_active: true }, "full_name", 500),
    enabled: !!rosterSession,
  });

  const { data: classTypes = [] } = useQuery({
    queryKey: ["classTypes"],
    queryFn: () => base44.entities.ClassType.filter({ is_active: true }),
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ["allSessions"],
    queryFn: () => base44.entities.ClassSession.list(),
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ["holidays"],
    queryFn: () => base44.entities.Holiday.list(),
    staleTime: 0,
  });

  const dayClosures = closuresOnDate(holidays, selectedDate);
  const holidayRecord = dayClosures[0] || null;
  const isHoliday = !!holidayRecord;
  const refreshClosures = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["holidays"] }),
    queryClient.invalidateQueries({ queryKey: ["sessions"] }),
  ]);

  const { data: bookings = [] } = useQuery({
    queryKey: ["bookings", selectedDate],
    queryFn: () => base44.entities.Booking.filter({ session_date: selectedDate }, "-created_date"),
  });

  const { data: waitlist = [] } = useQuery({
    queryKey: ["adminSessionWaitlist", selectedDate],
    queryFn: () => base44.entities.WaitlistEntry.filter({ session_date: selectedDate }, "position", 500),
  });

  const selectedDayKey = useMemo(() => DAY_NAMES[new Date(selectedDate + "T12:00:00").getDay()], [selectedDate]);

  const filteredSessions = useMemo(() => {
    return sessions
      .map(s => sessionForDate(s, selectedDate))
      .filter((s) => sessionOccursOnDate(s, selectedDate))
      .filter((s) => !instructorFilter || instructorMatches(s.instructor, instructorFilter))
      .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
  }, [sessions, selectedDate, selectedDayKey, instructorFilter]);

  const bookingCountMap = useMemo(() => {
    const map = {};
    bookings.filter((b) => b.status !== "cancelada").forEach((b) => { map[b.session_id] = (map[b.session_id] || 0) + 1; });
    return map;
  }, [bookings]);

  const roster = useMemo(() => bookings.filter((b) => b.session_id === rosterSession?.id && b.status !== "cancelada"), [bookings, rosterSession]);
  const rosterWaitlist = useMemo(() => waitlist.filter((entry) => entry.session_id === rosterSession?.id).sort((a, b) => (a.position || 0) - (b.position || 0)), [waitlist, rosterSession]);

  const handleRemoveWaitlist = async () => {
    if (!waitlistRemoveTarget) return;
    setRosterBusy(true);
    try {
      const { error: leaveError } = await supabase.rpc("leave_waitlist", { _entry_id: waitlistRemoveTarget.id });
      if (leaveError) throw leaveError;
      invalidateManualBookings(queryClient);
      queryClient.invalidateQueries({ queryKey: ["adminSessionWaitlist"] });
      toast.success("Aluna retirada da fila e crédito devolvido.");
      setWaitlistRemoveTarget(null);
    } catch (error) {
      toast.error(error?.message || "Não foi possível retirar da fila.");
    } finally {
      setRosterBusy(false);
    }
  };

  const handlePlaceFromWaitlist = async (entry) => {
    setRosterBusy(true);
    try {
      await placeFromWaitlist(entry);
      invalidateManualBookings(queryClient);
      queryClient.invalidateQueries({ queryKey: ["adminSessionWaitlist"] });
      toast.success(`${entry.student_name || "Aluna"} entrou na aula. O crédito reservado foi usado.`);
    } catch (error) {
      toast.error(error?.message || "Não foi possível colocar na aula.");
    } finally {
      setRosterBusy(false);
    }
  };

  const handleAddParticipant = async () => {
    const student = participantMode === "registered" ? activeStudents.find((s) => s.id === studentId) : null;
    if (participantMode === "registered" && !student) return toast.error("Selecione uma aluna.");
    if (participantMode === "guest" && !guestName.trim()) return toast.error("Informe o nome da participante.");
    setRosterBusy(true);
    try {
      await addManualBooking({ session: rosterSession, date: selectedDate, student, guestName, guestType, courtesy });
      invalidateManualBookings(queryClient);
      setStudentId("");
      setCourtesy(false);
      setGuestName("");
      toast.success("Participante adicionada à aula.");
    } catch (error) {
      toast.error(error?.message || "Não foi possível adicionar.");
    } finally {
      setRosterBusy(false);
    }
  };

  const handleRemoveParticipant = async () => {
    if (!removeTarget) return;
    setRosterBusy(true);
    try {
      await removeManualBooking(removeTarget);
      invalidateManualBookings(queryClient);
      toast.success("Participante retirada da aula.");
      setRemoveTarget(null);
    } catch (error) {
      invalidateManualBookings(queryClient);
      toast.error(error?.message || "Não foi possível retirar.");
    } finally {
      setRosterBusy(false);
    }
  };

  const handleClassTypeChange = (ctId) => {
    const ct = classTypes.find((c) => c.id === ctId);
    setForm({ ...form, class_type_id: ctId, class_type_name: ct?.name || "", max_students: ct?.max_students || 8 });
  };

  const handleSave = async () => {
    if (!form.class_type_id || !form.time) return toast.error("Preencha modalidade e horário");
    if (form.session_type === "once" && !form.specific_date) return toast.error("Informe a data da aula única");
    setSaving(true);
    try {
      const isRecurring = form.session_type !== "once";
      const { override_notes, session_overrides, ...fields } = form;
      const data = { ...fields, is_active: true, is_recurring: isRecurring };
      if (!isRecurring) {
        data.day_of_week = DAY_NAMES[new Date(form.specific_date + "T12:00:00").getDay()];
        data.date = form.specific_date;
      }
      
      if (editingId) {
        const original = sessions.find(s => s.id === editingId);
        if (!original) throw new Error("Horário não encontrado.");
        let patch;
        if (original.is_recurring && editScope === "from") {
          if (!isRecurring) throw new Error("Para transformar toda a grade em aula única, selecione alterar todo o histórico.");
          patch = recurringEditPatch(original, data, editFromDate);
        } else {
          patch = { ...data, session_overrides, session_versions: [] };
        }
        if (isRecurring) patch = { ...patch, ...occurrenceNotesPatch({ ...original, ...patch }, selectedDate, override_notes) };
        await base44.entities.ClassSession.update(editingId, patch);
        toast.success("Horário atualizado");
      } else {
        if (isRecurring && override_notes) data.session_overrides = { [selectedDate]: { notes: override_notes } };
        await base44.entities.ClassSession.create(data);
        notifyAllStudents({
          type: "schedule_change",
          title: "Novo horário na grade ✨",
          message: `${form.class_type_name || "Aula"} ${isRecurring ? `toda ${form.day_of_week}` : `dia ${form.specific_date}`} às ${form.time}.`,
          link: "/agenda",
        });
        toast.success("Horário criado");
      }
      await invalidateSessionViews(queryClient);
      setOpen(false);
      setForm(emptyForm);
      setEditingId(null);
    } catch (error) {
      toast.error(error?.message || "Erro ao salvar");
    }
    setSaving(false);
  };

  const handleEdit = (s) => {
    setEditScope("from");
    setEditFromDate(selectedDate);
    setForm({
      class_type_id: s.class_type_id || "",
      class_type_name: s.class_type_name || "",
      day_of_week: s.day_of_week || "segunda",
      time: s.time || "09:00",
      instructor: s.instructor || "",
      max_students: s.max_students || 8,
      notes: s.notes || "",
      session_type: s.is_recurring === false ? "once" : "weekly",
      specific_date: s.date || "",
      start_date: s.start_date || "",
      override_notes: occurrenceNotes(s, selectedDate),
      is_free: s.is_free === true,
      session_overrides: s.session_overrides || {},
    });
    setEditingId(s.id);
    setOpen(true);
  };

  const cancelParticipants = async (session, fromDate, onlyDate = false) => {
    for (const collection of ["Booking", "WaitlistEntry"]) {
      const records = await base44.entities[collection].filter({ session_id: session.id });
      for (const record of records) {
        if (!isCancelledOccurrence(record.session_date, fromDate, onlyDate, record.status)) continue;
        const result = await cancelStudioParticipant({ data: { recordId: record.id, collection } });
        if (result.reason === "delivery_failed") toast.error("Crédito devolvido, mas um e-mail não pôde ser enviado.");
      }
    }
    invalidateManualBookings(queryClient);
  };

  const handleDelete = async (session) => {
    if (session.is_recurring) {
      setDeleteTarget(session);
    } else {
      if (!confirm("Excluir esta aula única?")) return;
      await cancelParticipants(session, session.date || selectedDate, true);
      await base44.entities.ClassSession.delete(session.id);
      await invalidateSessionViews(queryClient);
        toast.success("Aula excluída");
    }
  };

  // Cancela apenas o dia: cria uma aula única "cancelada" como exceção
  const handleDeleteOneDay = async () => {
    const s = deleteTarget;
    const cancelled = s.cancelled_dates ? [...s.cancelled_dates, selectedDate] : [selectedDate];
    await base44.entities.ClassSession.update(s.id, { cancelled_dates: cancelled });
    await cancelParticipants(s, selectedDate, true);
    await invalidateSessionViews(queryClient);
    setDeleteTarget(null);
    toast.success("Aula cancelada para este dia");
  };

  // Encerra a grade a partir da data escolhida: passado e semanas anteriores ficam intactos
  const handleDeleteAll = async () => {
    const s = deleteTarget;
    const endDate = selectedDate;
    await base44.entities.ClassSession.update(s.id, { end_date: endDate });
    // Cancela reservas da data escolhida em diante (o banco devolve o crédito)
    await cancelParticipants(s, endDate);
    notifyAllStudents({
      type: "schedule_change",
      title: "Horário removido da grade",
      message: `${s.class_type_name || "Aula"} de ${s.day_of_week || ""} às ${s.time || ""} não acontecerá mais a partir de ${format(new Date(endDate + "T12:00:00"), "dd/MM/yyyy")}.`,
      link: "/agenda",
    });
    await invalidateSessionViews(queryClient);
    setDeleteTarget(null);
    toast.success("Horário encerrado a partir desta data");
  };

  // Mini calendário (igual ao Schedule)
  const renderCalendar = () => {
    const monthStart = startOfMonth(calendarMonth);
    const monthEnd = endOfMonth(calendarMonth);
    const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    const days = [];
    let cur = calStart;
    while (cur <= calEnd) { days.push(cur); cur = addDays(cur, 1); }
    const today = new Date();
    const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

    return (
      <div className="absolute top-full left-0 mt-2 z-50 bg-card border border-border rounded-2xl shadow-xl p-4 w-72">
        <div className="flex items-center justify-between mb-3">
          <button onClick={() => setCalendarMonth(subMonths(calendarMonth, 1))} className="p-1 hover:bg-muted rounded-lg">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="text-sm font-semibold capitalize">
            {format(calendarMonth, "MMMM yyyy", { locale: ptBR })}
          </p>
          <button onClick={() => setCalendarMonth(addMonths(calendarMonth, 1))} className="p-1 hover:bg-muted rounded-lg">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-7 gap-0.5 mb-1">
          {dayNames.map((d) => (
            <div key={d} className="text-center text-[10px] font-medium text-muted-foreground py-1">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {days.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const isCurrentMonth = isSameMonth(day, calendarMonth);
            const isSelected = dateStr === selectedDate;
            const isToday = isSameDay(day, today);
            return (
              <button
                key={dateStr}
                onClick={() => {
                  if (!isCurrentMonth) return;
                  setSelectedDate(dateStr);
                  setWeekAnchor(day);
                  setCalendarOpen(false);
                }}
                disabled={!isCurrentMonth}
                className={`aspect-square rounded-lg text-xs font-medium transition-colors flex items-center justify-center
                  ${!isCurrentMonth ? "opacity-0 pointer-events-none" : ""}
                  ${isSelected ? "bg-primary text-primary-foreground" : ""}
                  ${!isSelected && isToday ? "bg-primary/10 text-primary font-bold" : ""}
                  ${!isSelected && !isToday && isCurrentMonth ? "hover:bg-muted" : ""}
                `}
              >
                {format(day, "d")}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const formattedDate = format(new Date(selectedDate + "T12:00:00"), "EEEE, d 'de' MMMM", { locale: ptBR });

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
         <h2 className="font-heading text-base font-semibold">{title}</h2>
         {canCreate && (
           <Button size="sm" className="rounded-full gap-2 text-xs" onClick={() => { setForm({ ...emptyForm, start_date: selectedDate }); setEditingId(null); setOpen(true); }}>
             <Plus className="h-4 w-4" /> Novo Horário
           </Button>
         )}
       </div>

      {/* Seletor de data com calendário — igual ao das alunas */}
      <div className="relative mb-3">
        <button
          onClick={() => setCalendarOpen((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-muted/40 border border-border hover:border-primary/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium capitalize">{formattedDate}</span>
          </div>
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${calendarOpen ? "rotate-90" : ""}`} />
        </button>
        {calendarOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setCalendarOpen(false)} />
            {renderCalendar()}
          </>
        )}
      </div>

      <DaySelector
        selectedDate={selectedDate}
        onSelectDate={(dateStr) => setSelectedDate(dateStr)}
        weekAnchor={weekAnchor}
        onWeekChange={(newAnchor) => setWeekAnchor(newAnchor)}
      />

      {canCreate && <div className="mt-3 space-y-2">
        <Button variant="outline" className="w-full gap-2" onClick={() => setClosureEditor({ record: null })}>
          <PartyPopper className="h-4 w-4" /> Marcar feriado, recesso ou férias
        </Button>
        {dayClosures.map(record => <Button key={record.id} variant="secondary" className="w-full justify-between gap-2 h-auto py-3" onClick={() => setClosureEditor({ record })}>
          <span className="text-left break-words">{closureType(record).emoji} {closureType(record).label} · {format(new Date((record.start_date || record.date) + "T12:00:00"), "dd/MM/yyyy")}{record.end_date && record.end_date !== (record.start_date || record.date) ? ` a ${format(new Date(record.end_date + "T12:00:00"), "dd/MM/yyyy")}` : ""}</span>
          <Pencil className="h-4 w-4 shrink-0" />
        </Button>)}
      </div>}

      {/* Lista de aulas do dia */}
      <div className="mt-4 space-y-3">
        {isHoliday ? (
          <ClosureNotice closure={holidayRecord} />
        ) : filteredSessions.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <CalendarDays className="h-8 w-8 mx-auto mb-3 opacity-30" />
            <p className="font-medium">Nenhuma aula neste dia</p>
            {canCreate && <p className="text-xs mt-1">Clique em "Novo Horário" para adicionar</p>}
          </div>
        ) : (
          filteredSessions.map((s) => {
            const booked = bookingCountMap[s.id] || 0;
            const max = s.max_students || 8;
            const isFull = booked >= max;
            return (
              <div key={s.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <Clock className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs">{s.class_type_name} · {s.time}{s.is_free && <span className="ml-1 text-primary">· 🎁 Gratuita</span>}</p>
                       {s.instructor && (
                         <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                           <User className="h-3 w-3" /> {s.instructor}
                         </p>
                       )}
                       <div className="flex items-center gap-2 mt-1 flex-wrap">
                         <span className={`text-[10px] flex items-center gap-1 ${isFull ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                          <Users className="h-3 w-3" /> {booked}/{max} {isFull ? "Lotada" : ""}
                        </span>
                        {!s.is_recurring && (
                          <span className="text-[10px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Única</span>
                        )}
                        {splitNotes(s.notes).map((n, i) => (
                            <span key={`n${i}`} className="text-[10px] bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{n}</span>
                          ))}
                          {splitNotes(s.session_overrides?.[selectedDate]?.notes).map((n, i) => (
                            <span key={`o${i}`} className="text-[10px] bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 px-2 py-0.5 rounded-full">📝 {n}</span>
                          ))}
                       </div>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {canCreate && (
                      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => { setRosterSession(s); setStudentId(""); setGuestName(""); setCourtesy(false); }}>
                        <Users className="h-4 w-4" /> Alunas
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" aria-label={`Editar ${s.class_type_name} às ${s.time}`} onClick={() => handleEdit(s)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Excluir ${s.class_type_name} às ${s.time}`} onClick={() => handleDelete(s)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {closureEditor && <StudioClosureDialog date={selectedDate} record={closureEditor.record} onClose={() => setClosureEditor(null)} onSaved={refreshClosures} />}

      <Dialog open={!!rosterSession} onOpenChange={(value) => { if (!value && !rosterBusy) setRosterSession(null); }}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">Alunas da aula</DialogTitle>
            <DialogDescription>{rosterSession?.class_type_name} · {rosterSession?.time} · {format(new Date(selectedDate + "T12:00:00"), "dd/MM/yyyy")}</DialogDescription>
          </DialogHeader>
          <p className="text-sm font-medium">{roster.length}/{rosterSession?.max_students || 8} vagas ocupadas</p>
          <div className="divide-y divide-border border-y border-border">
            {roster.length === 0 && <p className="text-sm text-muted-foreground py-3">Nenhuma participante nesta aula.</p>}
            {roster.map((booking) => (
              <div key={booking.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium break-words">{booking.student_name || booking.student_email}</p>
                  <p className="text-xs text-muted-foreground">{booking.guest_type === "experimental" ? "Experimental" : booking.guest_type === "avulsa" ? "Avulsa" : booking.status === "presente" ? "Presente" : booking.status === "faltou" ? "Faltou" : "Cadastrada"}</p>
                </div>
                <Button size="icon" variant="ghost" aria-label={`Retirar ${booking.student_name || "participante"}`} title="Retirar da aula" disabled={rosterBusy} onClick={() => setRemoveTarget(booking)}>
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
          {rosterWaitlist.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Fila de espera ({rosterWaitlist.length})</p>
              <div className="divide-y divide-border border-y border-border">
                {rosterWaitlist.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">#{entry.position} · {entry.student_name || entry.student_email}</p>
                      <p className="text-xs text-muted-foreground">Crédito reservado</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                    <Button size="sm" variant="outline" className="gap-1" disabled={rosterBusy} onClick={() => handlePlaceFromWaitlist(entry)} title="Colocar na aula">
                      <UserPlus className="h-4 w-4" /> Colocar na aula
                    </Button>
                    <Button size="icon" variant="ghost" aria-label={`Retirar ${entry.student_name || "aluna"} da fila`} title="Retirar da fila" disabled={rosterBusy} onClick={() => setWaitlistRemoveTarget(entry)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-3">
            <p className="text-sm font-semibold">Adicionar participante</p>
            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant={participantMode === "registered" ? "default" : "outline"} onClick={() => setParticipantMode("registered")}>Cadastrada</Button>
              <Button size="sm" variant={participantMode === "guest" ? "default" : "outline"} onClick={() => setParticipantMode("guest")}>Sem cadastro</Button>
            </div>
            {participantMode === "registered" ? (
              <div className="space-y-1">
                <Label>Aluna</Label>
                <Select value={studentId} onValueChange={setStudentId}>
                  <SelectTrigger><SelectValue placeholder="Selecione a aluna" /></SelectTrigger>
                  <SelectContent>
                    {activeStudents.map((student) => <SelectItem key={student.id} value={student.id}>{student.full_name || student.email} · {getCredits(student)} crédito(s)</SelectItem>)}
                  </SelectContent>
                </Select>
                {studentId && (
                  <label className="flex items-center gap-2 text-sm pt-1 cursor-pointer">
                    <input type="checkbox" checked={courtesy} onChange={(e) => setCourtesy(e.target.checked)} />
                    Não descontar crédito (cortesia / degustação)
                  </label>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1"><Label htmlFor="guest-name">Nome</Label><Input id="guest-name" value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Nome da participante" /></div>
                <div className="space-y-1"><Label>Tipo</Label><Select value={guestType} onValueChange={setGuestType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="experimental">Experimental</SelectItem><SelectItem value="avulsa">Avulsa</SelectItem></SelectContent></Select></div>
              </div>
            )}
            <Button className="w-full gap-2" onClick={handleAddParticipant} disabled={rosterBusy}>
              {rosterBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Adicionar à aula
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!removeTarget} onOpenChange={(value) => { if (!value && !rosterBusy) setRemoveTarget(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Retirar da aula?</DialogTitle><DialogDescription>{removeTarget?.student_name} sairá desta aula. Se houver fila de espera, a próxima aluna entrará automaticamente. O crédito será devolvido quando aplicável.</DialogDescription></DialogHeader>
          <div className="flex justify-end gap-2"><Button variant="outline" disabled={rosterBusy} onClick={() => setRemoveTarget(null)}>Voltar</Button><Button variant="destructive" disabled={rosterBusy} onClick={handleRemoveParticipant}>{rosterBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Retirar"}</Button></div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!waitlistRemoveTarget} onOpenChange={(value) => { if (!value && !rosterBusy) setWaitlistRemoveTarget(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Retirar da fila?</DialogTitle><DialogDescription>{waitlistRemoveTarget?.student_name || "A aluna"} sairá da fila de espera e o crédito reservado será devolvido imediatamente.</DialogDescription></DialogHeader>
          <div className="flex justify-end gap-2"><Button variant="outline" disabled={rosterBusy} onClick={() => setWaitlistRemoveTarget(null)}>Voltar</Button><Button variant="destructive" disabled={rosterBusy} onClick={handleRemoveWaitlist}>{rosterBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Retirar da fila"}</Button></div>
        </DialogContent>
      </Dialog>

      {/* Dialog confirmar exclusão de recorrente */}
      {deleteTarget && (
        <DeleteRecurringDialog
          session={deleteTarget}
          date={format(new Date(selectedDate + "T12:00:00"), "dd/MM/yyyy")}
          onCancel={() => setDeleteTarget(null)}
          onDeleteOne={handleDeleteOneDay}
          onDeleteAll={handleDeleteAll}
        />
      )}

      {/* Dialog criar/editar */}
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) { setForm(emptyForm); setEditingId(null); } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-heading">{editingId ? "Editar" : "Novo"} Horário</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {editingId && sessions.find(s => s.id === editingId)?.is_recurring && (
              <div className="space-y-2">
                <Label>Aplicar alterações</Label>
                <Select value={editScope} onValueChange={setEditScope}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="from">Alterar a partir desta data</SelectItem>
                    <SelectItem value="all">Alterar todo o histórico</SelectItem>
                  </SelectContent>
                </Select>
                {editScope === "from" ? <div className="space-y-1"><Label htmlFor="edit-from-date">A partir de</Label><Input id="edit-from-date" type="date" value={editFromDate} onChange={e => setEditFromDate(e.target.value)} className="mobile-native-field w-full" /></div> : <p className="text-sm text-destructive">Atenção: esta opção também altera as aulas passadas e a professora no histórico de presenças.</p>}
              </div>
            )}
            <div>
              <Label>Tipo de Aula *</Label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {[{ v: "weekly", label: "Semanal (grade fixa)" }, { v: "once", label: "Aula única" }].map(({ v, label }) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setForm({ ...form, session_type: v })}
                    className={`rounded-lg border px-3 py-2 text-sm text-left transition-colors ${form.session_type === v ? "border-primary bg-primary/10 text-primary font-medium" : "border-border text-muted-foreground hover:border-primary/50"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label>Modalidade *</Label>
              <Select value={form.class_type_id} onValueChange={handleClassTypeChange}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {classTypes.map((ct) => (
                    <SelectItem key={ct.id} value={ct.id}>{ct.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {form.session_type === "weekly" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                <Label>Dia da Semana *</Label>
                <Select value={form.day_of_week} onValueChange={(v) => setForm({ ...form, day_of_week: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DAYS.map((d) => (
                      <SelectItem key={d.key} value={d.key}>{d.full}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                </div>
                <div className="min-w-0">
                  <Label>Data de início</Label>
                  <Input type="date" disabled={!!editingId && editScope === "from"} value={form.start_date || ""} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="mobile-native-field h-8 w-full block" />
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <Label>Data da Aula *</Label>
                <Input type="date" value={form.specific_date} onChange={(e) => setForm({ ...form, specific_date: e.target.value })} className="mobile-native-field h-8 w-full block" />
              </div>
            )}

            <div className="grid grid-cols-[118px_88px] gap-2 sm:grid-cols-2 sm:gap-3">
              <div className="min-w-0">
                <Label>Horário *</Label>
                <Input type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} className="mobile-native-field h-8 w-full block" />
              </div>
              <div className="min-w-0">
                <Label>Máx. Alunas</Label>
                <Input type="number" value={form.max_students} onChange={(e) => setForm({ ...form, max_students: parseInt(e.target.value) || 8 })} className="mobile-native-field h-8 w-full block" />
              </div>
            </div>

            <label className="flex items-start gap-2 rounded-lg border border-border p-3 cursor-pointer">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={form.is_free === true} onChange={(e) => setForm({ ...form, is_free: e.target.checked })} />
              <span className="text-sm">
                <span className="font-medium">Aula gratuita</span>
                <span className="block text-xs text-muted-foreground">Não desconta créditos. A aluna precisa estar com o plano ativo.</span>
              </span>
            </label>

            <div>
              <Label>Professora</Label>
              {teachers.length > 0 ? (
                <Select
                  value={form.instructor || "__none__"}
                  onValueChange={(v) => setForm({ ...form, instructor: v === "__none__" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Selecione a professora" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Sem professora definida</SelectItem>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.full_name || t.email}>
                        {t.full_name || t.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  value={form.instructor}
                  onChange={(e) => setForm({ ...form, instructor: e.target.value })}
                  placeholder="Cadastre professoras em Admin › Alunas"
                />
              )}
            </div>

            <div>
              <Label>Observações gerais</Label>
              <NotesListEditor value={form.notes} onChange={(v) => setForm((f) => ({ ...f, notes: v }))} placeholder="Ex: Vir de salto" />
            </div>

            {form.session_type === "weekly" && (
              <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 mb-2">📝 Observação específica (apenas para {formattedDate})</p>
                <NotesListEditor value={form.override_notes} onChange={(v) => setForm((f) => ({ ...f, override_notes: v }))} placeholder="Ex: Com salto, Sem salto..." />
              </div>
            )}

            <Button onClick={handleSave} disabled={saving} className="w-full rounded-full">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? "Salvar alterações" : "Criar Horário"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}