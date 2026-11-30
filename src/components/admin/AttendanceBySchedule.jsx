import { instructorMatches } from "@/lib/instructorMatch";
import React, { useState, useMemo, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { format, addDays, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Check, X, Clock, Users, ChevronDown, ChevronUp, UserPlus, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { getCredits } from "@/utils";
import { addManualBooking, removeManualBooking, invalidateManualBookings } from "@/lib/adminBooking";
import { sessionOccursOnDate } from "@/lib/sessionVisibility";
import { sessionForDate } from "@/lib/sessionHistory";

const DAYS = [
  { key: "segunda", label: "Seg" }, { key: "terca", label: "Ter" },
  { key: "quarta", label: "Qua" }, { key: "quinta", label: "Qui" },
  { key: "sexta", label: "Sex" }, { key: "sabado", label: "Sáb" },
  { key: "domingo", label: "Dom" },
];

function getDateForDay(dayKey) {
  const dayMap = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
  const today = new Date();
  const todayDay = today.getDay();
  const targetDay = dayMap[dayKey];
  let diff = targetDay - todayDay;
  if (diff < 0) diff += 7;
  return format(addDays(today, diff), "yyyy-MM-dd");
}

function getTodayKey() {
  const days = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  return days[new Date().getDay()];
}

const statusOptions = [
  { value: "confirmada", label: "Confirmada", cls: "bg-primary/10 text-primary" },
  { value: "presente", label: "Presente", cls: "bg-green-100 text-green-700" },
  { value: "faltou", label: "Faltou", cls: "bg-destructive/10 text-destructive" },
  { value: "cancelada", label: "Cancelar (remover)", cls: "bg-muted text-muted-foreground" },
];

export default function AttendanceBySchedule({ initialDate = "", instructorFilter = "" }) {
   const queryClient = useQueryClient();
   const [expandedSession, setExpandedSession] = useState(null);
   const [weekAnchor, setWeekAnchor] = useState(() => {
     if (initialDate) return new Date(initialDate + "T12:00:00");
     return new Date();
   });
   const [selectedDate, setSelectedDate] = useState(initialDate || format(new Date(), "yyyy-MM-dd"));
   const [addStudentDialog, setAddStudentDialog] = useState(null);
    const [addStudentForm, setAddStudentForm] = useState({ selectedUserId: "", isAvulsa: false, guestName: "", guestType: "experimental" });
   const [addingStudent, setAddingStudent] = useState(false);

   const selectedDayKey = useMemo(() => {
     const days = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
     return days[new Date(selectedDate + "T12:00:00").getDay()];
   }, [selectedDate]);

  const { data: sessions = [], isLoading: loadingSessions } = useQuery({
    queryKey: ["adminSessions", selectedDate],
    queryFn: async () => {
      const all = await base44.entities.ClassSession.list();
      return all.map(s => sessionForDate(s, selectedDate)).filter(s => sessionOccursOnDate(s, selectedDate));
    },
  });

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ["adminBookingsAtt", selectedDate],
    queryFn: () => base44.entities.Booking.filter({ session_date: selectedDate }, "-created_date", 200),
    enabled: !!selectedDate,
  });

  const { data: activeStudents = [] } = useQuery({
    queryKey: ["activeStudentsForAttendance"],
    queryFn: () => base44.entities.User.filter({ is_active: true }, "full_name", 200),
  });

  const sortedSessions = useMemo(() => sessions.filter((s) => !instructorFilter || instructorMatches(s.instructor, instructorFilter)).sort((a, b) => (a.time || "").localeCompare(b.time || "")), [sessions, instructorFilter]);

  const bookingsBySession = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      if (!map[b.session_id]) map[b.session_id] = [];
      map[b.session_id].push(b);
    });
    return map;
  }, [bookings]);

  const handleStatus = async (bookingId, status) => {
    try {
      const booking = bookings.find((b) => b.id === bookingId);
      if (status === "cancelada" && booking) await removeManualBooking(booking);
      else await base44.entities.Booking.update(bookingId, { status });
      invalidateManualBookings(queryClient);
      toast.success("Status atualizado");
    } catch (error) {
      toast.error(error?.message || "Erro ao atualizar");
    }
  };

  const handleMarkAll = async (sessionId, status) => {
    const list = (bookingsBySession[sessionId] || []).filter((b) => b.status === "confirmada");
    await Promise.all(list.map((b) => base44.entities.Booking.update(b.id, { status })));
    queryClient.invalidateQueries({ queryKey: ["adminBookingsAtt"] });
    toast.success(`${list.length} alunas marcadas como ${status}`);
  };

  const handleAddStudent = async () => {
     if (!addStudentForm.selectedUserId && !addStudentForm.isAvulsa) return toast.error("Selecione uma aluna");
    setAddingStudent(true);
    try {
      const session = addStudentDialog.session;
       const student = addStudentForm.isAvulsa ? null : activeStudents.find(s => s.id === addStudentForm.selectedUserId);
       await addManualBooking({ session, date: selectedDate, student, guestName: addStudentForm.guestName, guestType: addStudentForm.guestType, courtesy: Boolean(addStudentForm.courtesy) });
       invalidateManualBookings(queryClient);
       toast.success("Participante adicionada!");
      setAddStudentDialog(null);
       setAddStudentForm({ selectedUserId: "", isAvulsa: false, guestName: "", guestType: "experimental" });
     } catch (error) {
       toast.error(error?.message || "Erro ao adicionar");
    }
    setAddingStudent(false);
  };

  const formattedDate = format(new Date(selectedDate + "T12:00:00"), "EEEE, d 'de' MMMM", { locale: ptBR });

  // Renderizar semana (igual ao Schedule)
  const weekStart = startOfWeek(weekAnchor, { weekStartsOn: 0 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  return (
    <div>
      {/* Navegação da semana */}
      <div className="flex items-center gap-1 mb-2">
        <button onClick={() => setWeekAnchor(addDays(weekAnchor, -7))} className="p-1.5 rounded-lg hover:bg-muted transition-colors shrink-0">
          <ChevronLeft className="h-4 w-4 text-muted-foreground" />
        </button>

        <div className="grid grid-cols-7 gap-0.5 flex-1">
          {weekDays.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const isSelected = dateStr === selectedDate;
            const dayLabel = format(day, "EEEEE", { locale: ptBR });
            const dayNum = format(day, "d");
            return (
              <button
                key={dateStr}
                onClick={() => setSelectedDate(dateStr)}
                className={`flex flex-col items-center justify-center rounded-xl py-2 px-0.5 text-center transition-colors font-body min-w-0 ${
                  isSelected
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-primary/10 hover:text-primary"
                }`}
              >
                <span className="text-[10px] font-medium capitalize leading-none">{dayLabel}</span>
                <span className="text-sm font-bold leading-tight">{dayNum}</span>
              </button>
            );
          })}
        </div>

        <button onClick={() => setWeekAnchor(addDays(weekAnchor, 7))} className="p-1.5 rounded-lg hover:bg-muted transition-colors shrink-0">
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>
      <div className="flex items-center justify-center gap-6 mb-3">
        <p className="text-xs text-muted-foreground capitalize flex-1 text-left">{format(new Date(selectedDate + "T12:00:00"), "EEEE, d 'de' MMMM", { locale: ptBR })}</p>
        <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="h-7 text-xs w-32" />
      </div>

      {loadingSessions ? (
        Array(2).fill(0).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg mb-1.5" />)
      ) : sortedSessions.length === 0 ? (
        <p className="text-center text-muted-foreground py-4 text-xs">Nenhuma aula neste dia</p>
      ) : (
        <div className="space-y-1.5">
          {sortedSessions.map((session) => {
            const sessionBookings = bookingsBySession[session.id] || [];
            const present = sessionBookings.filter((b) => b.status === "presente").length;
            const activeCount = sessionBookings.filter((b) => b.status !== "cancelada").length;
            const isExpanded = expandedSession === session.id;

            return (
              <div key={session.id} className="rounded-lg border border-border bg-card overflow-hidden">
                <button
                  className="w-full flex items-center justify-between gap-2 p-2 text-left hover:bg-muted/30 transition-colors"
                  onClick={() => setExpandedSession(isExpanded ? null : session.id)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center shrink-0">
                      <Clock className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <div className="min-w-0">
                       <p className="font-semibold text-xs truncate">{session.class_type_name} — {session.time}</p>
                       <p className="text-[10px] text-muted-foreground truncate">{session.instructor || ""}</p>
                     </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <Badge className="bg-green-100 text-green-700 border-0 text-[9px] h-5 px-1.5 gap-0.5">
                      <Check className="h-3 w-3" />{present}
                    </Badge>
                    <Badge className="bg-primary/10 text-primary border-0 text-[9px] h-5 px-1.5 gap-0.5">
                      <Users className="h-3 w-3" />{activeCount}
                    </Badge>
                    {isExpanded ? <ChevronUp className="h-3 w-3 text-muted-foreground" /> : <ChevronDown className="h-3 w-3 text-muted-foreground" />}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-border">
                    {/* Botões de chamada em lote — sempre visíveis */}
                    <div className="flex gap-1 px-2 py-1 bg-muted/20 border-b border-border">
                      <Button size="sm" variant="outline" className="text-[9px] h-6 gap-0.5 flex-1 text-green-700 border-green-300"
                        onClick={() => handleMarkAll(session.id, "presente")}>
                        <Check className="h-2.5 w-2.5" /> Presentes
                      </Button>
                      <Button size="sm" variant="outline" className="text-[9px] h-6 gap-0.5 flex-1 text-destructive border-destructive/30"
                        onClick={() => handleMarkAll(session.id, "faltou")}>
                        <X className="h-2.5 w-2.5" /> Faltaram
                      </Button>
                      <Button size="sm" variant="outline" className="text-[9px] h-6 gap-0.5 flex-1 text-primary border-primary/30"
                         onClick={() => { setAddStudentDialog({ session }); setAddStudentForm({ selectedUserId: "", isAvulsa: false, guestName: "", guestType: "experimental" }); }}>
                        <UserPlus className="h-2.5 w-2.5" /> Adicionar
                      </Button>
                    </div>
                    {sessionBookings.length === 0 ? (
                      <p className="text-center text-muted-foreground text-[9px] py-2">Nenhuma reserva</p>
                    ) : (
                      <div className="divide-y divide-border">
                        {(() => {
                          // Esconde canceladas e dedupe por email (presente > faltou > confirmada)
                          const priority = { presente: 4, faltou: 3, confirmada: 2 };
                          const byEmail = new Map();
                          sessionBookings
                            .filter((b) => b.status !== "cancelada")
                            .forEach((b) => {
                              const k = b.student_email || b.id;
                              const prev = byEmail.get(k);
                              if (!prev || (priority[b.status] || 0) > (priority[prev.status] || 0)) {
                                byEmail.set(k, b);
                              }
                            });
                          const unique = Array.from(byEmail.values());
                          if (unique.length === 0) {
                            return <p className="text-center text-muted-foreground text-[9px] py-2">Nenhuma reserva</p>;
                          }
                          return unique.map((booking) => {
                            const statusOpt = statusOptions.find((s) => s.value === booking.status) || statusOptions[0];
                            return (
                              <div key={booking.id} className="flex items-center justify-between gap-1 px-2 py-1.5">
                                <div className="min-w-0">
                                  <p className="font-medium text-[10px] truncate">{booking.student_name || "—"}</p>
                                </div>
                                <Select value={booking.status} onValueChange={(v) => handleStatus(booking.id, v)}>
                                  <SelectTrigger className="w-28 h-6 text-[9px]">
                                    <Badge className={`${statusOpt.cls} border-0 text-[8px]`}>{statusOpt.label}</Badge>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {statusOptions.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* Dialog adicionar aluna na aula */}
      {addStudentDialog && (
        <Dialog open={!!addStudentDialog} onOpenChange={() => setAddStudentDialog(null)}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle className="font-heading text-base">Adicionar Aluna na Aula</DialogTitle>
            </DialogHeader>
            <div className="py-1 text-xs text-muted-foreground mb-2">
              {addStudentDialog.session.class_type_name} — {addStudentDialog.session.time} — {selectedDate}
            </div>
            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  onClick={() => setAddStudentForm(f => ({ ...f, isAvulsa: false }))}
                   className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${!addStudentForm.isAvulsa ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-border"}`}
                >
                  Aluna ativa
                </button>
                <button
                  onClick={() => setAddStudentForm(f => ({ ...f, isAvulsa: true, selectedUserId: "" }))}
                   className={`flex-1 py-2 rounded-lg text-sm font-medium border transition-colors ${addStudentForm.isAvulsa ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-border"}`}
                >
                   Sem cadastro
                </button>
              </div>
              {!addStudentForm.isAvulsa && (
                <div>
                  <Label className="text-xs mb-1 block">Selecione a aluna</Label>
                  <Select
                    value={addStudentForm.selectedUserId}
                    onValueChange={(v) => setAddStudentForm(f => ({ ...f, selectedUserId: v }))}
                  >
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="Escolha uma aluna..." />
                    </SelectTrigger>
                    <SelectContent>
                      {activeStudents.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.full_name || s.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {addStudentForm.selectedUserId && (() => {
                    const st = activeStudents.find(s => s.id === addStudentForm.selectedUserId);
                    const credits = st ? getCredits(st) : 0;
                    return st ? (
                      <p className="text-xs text-muted-foreground mt-1">
                        Créditos atuais: <strong>{credits}</strong>
                        {credits === 0 && <span className="text-destructive ml-1">(sem créditos — entra sem cobrar, saldo fica 0)</span>}
                      </p>
                    ) : null;
                  })()}
                  {addStudentForm.selectedUserId && (
                    <label className="flex items-center gap-2 text-sm mt-2 cursor-pointer">
                      <input type="checkbox" checked={Boolean(addStudentForm.courtesy)} onChange={(e) => setAddStudentForm(f => ({ ...f, courtesy: e.target.checked }))} />
                      Não descontar crédito (cortesia / degustação)
                    </label>
                  )}
                  
                </div>
              )}
              {addStudentForm.isAvulsa && (
                 <div className="space-y-2">
                   <Label htmlFor="attendance-guest-name" className="text-xs">Nome</Label>
                   <Input id="attendance-guest-name" value={addStudentForm.guestName} onChange={(e) => setAddStudentForm(f => ({ ...f, guestName: e.target.value }))} placeholder="Nome da participante" />
                   <Select value={addStudentForm.guestType} onValueChange={(v) => setAddStudentForm(f => ({ ...f, guestType: v }))}>
                     <SelectTrigger><SelectValue /></SelectTrigger>
                     <SelectContent><SelectItem value="experimental">Experimental</SelectItem><SelectItem value="avulsa">Avulsa</SelectItem></SelectContent>
                   </Select>
                 </div>
              )}
              <Button onClick={handleAddStudent} disabled={addingStudent} className="w-full rounded-full">
                {addingStudent ? <Loader2 className="h-4 w-4 animate-spin" /> : "Adicionar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}