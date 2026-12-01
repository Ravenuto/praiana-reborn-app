import React, { useState, useMemo } from "react";
import { base44 } from "@/api/base44Client";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, addDays, startOfMonth, endOfMonth, isSameMonth, startOfWeek, endOfWeek, isSameDay, addMonths, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import DaySelector from "@/components/schedule/DaySelector";
import SessionCard from "@/components/schedule/SessionCard";
import CreditBanner from "@/components/schedule/CreditBanner";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarDays, ChevronLeft, ChevronRight, X, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { createNotification } from "@/hooks/useNotifications";
import { getCredits } from "@/utils";
import { isPausedOn } from "@/lib/planPause";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { getStudioSettings } from "@/lib/studioSettings";
import RaissaBlobs from "@/components/shared/RaissaBlobs";
import SectionHeader from "@/components/shared/SectionHeader";
import { promoteFromWaitlist } from "@/lib/waitlist";
import { parseDateSafe } from "@/lib/dates";
import { useRoles } from "@/lib/roles";
import { notifyWaitlistEntered } from "@/lib/notifications.functions";
import { sessionOccursOnDate } from "@/lib/sessionVisibility";
import { sessionForDate } from "@/lib/sessionHistory";
import { closuresOnDate } from "@/lib/studioClosures";
import ClosureNotice from "@/components/schedule/ClosureNotice";

function formatSafe(value, pattern, options) {
  const d = parseDateSafe(value);
  return d ? format(d, pattern, options) : "";
}

function getTodayDayKey() {
  const days = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  return days[new Date().getDay()];
}

function getDayKey(date) {
  const days = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  return days[date.getDay()];
}

export default function Schedule() {
  const { user } = useAuth();
  const { mode } = useRoles();
  const isTeacher = mode === "professor";
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [weekAnchor, setWeekAnchor] = useState(new Date()); // início da semana exibida no DaySelector
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [loadingSession, setLoadingSession] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const selectedDay = useMemo(() => getDayKey(parseDateSafe(selectedDate) || new Date()), [selectedDate]);

  // Lógica de datas permitidas para a aluna (dentro do período do plano)
  // Mesma query key que CreditBanner para sincronizar créditos em tempo real
  const { data: userData } = useQuery({
    queryKey: ["userCredits", user?.email],
    queryFn: async () => {
      const [u] = await base44.entities.User.filter({ email: user?.email }, "-created_date", 1);
      return u || null;
    },
    enabled: !!user?.email,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  // Data mínima e máxima baseadas no plano
  const planDates = useMemo(() => {
    const isAdmin = user?.role === "admin";
    if (isAdmin) return { min: null, max: null }; // admin sem restrição
    const startStr = userData?.data?.plan_start_date || userData?.plan_start_date;
    const start = parseDateSafe(startStr);
    if (!start) return { min: null, max: null };
    // Sempre respeita a validade real do plano (inclui extensões manuais)
    const endStr = String(userData?.plan_end_date || userData?.data?.plan_end_date || "").slice(0, 10);
    const max = /^\d{4}-\d{2}-\d{2}$/.test(endStr) ? endStr : format(addDays(start, 31), "yyyy-MM-dd");
    return { min: format(start, "yyyy-MM-dd"), max };
  }, [userData, user]);

  const isPaused = isPausedOn({ ...(userData || {}), ...(userData?.data || {}) }, selectedDate) && !isTeacher && user?.role !== "admin";
  const pausedAt = userData?.data?.plan_paused_at || userData?.plan_paused_at || null;

  const isDateAllowed = (dateStr) => {
    if (isTeacher || (!planDates.min && !planDates.max)) return true;
    if (planDates.min && dateStr < planDates.min) return false;
    if (planDates.max && dateStr > planDates.max) return false;
    return true;
  };

  const userCredits = getCredits(userData);
  const hasCredits = user?.role === "admin" || userCredits > 0;

  const { data: studioSettings } = useQuery({
    queryKey: ["studioSettings"],
    queryFn: () => getStudioSettings(),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
  const bookingMinHours = parseInt(studioSettings?.booking_min_hours || "4", 10);
  const cancelMinHours = parseInt(studioSettings?.cancel_min_hours || "4", 10);

  const { data: holidayData = [], isLoading: loadingClosures } = useQuery({
    queryKey: ["holidays"],
    queryFn: () => base44.entities.Holiday.list(),
    staleTime: 0
  });
  const holidayRecord = closuresOnDate(holidayData, selectedDate)[0] || null;
  const isHoliday = !!holidayRecord;

  const { data: sessions = [], isLoading: loadingSessions } = useQuery({
    queryKey: ["sessions", selectedDay, selectedDate],
    queryFn: async () => {
      const all = await base44.entities.ClassSession.list();
      return all.map(s => sessionForDate(s, selectedDate)).filter((s) => sessionOccursOnDate(s, selectedDate));
    },
    enabled: !loadingClosures && !isHoliday
  });

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ["bookings", selectedDate],
    queryFn: async () => {
      const all = await base44.entities.Booking.filter({ session_date: selectedDate }, "-created_date", 100);
      return all.filter(b => b.status !== 'cancelada'); // Não contar canceladas
    }
  });

  const { data: allWaitlist = [] } = useQuery({
    queryKey: ["allWaitlist", selectedDate],
    queryFn: async () => {
      // Libera filas de turmas já fechadas e devolve o crédito reservado.
      try {
        const { data: released } = await supabase.rpc("expire_waitlist_holds");
        const { data: expired } = await supabase.rpc("expire_plan_credits");
        if (released > 0 || expired > 0) queryClient.invalidateQueries({ queryKey: ["userCredits"] });
      } catch { /* backstop horário no banco */ }
      return base44.entities.WaitlistEntry.filter({ session_date: selectedDate }, "position", 100);
    }
  });

  const { data: myBookings = [] } = useQuery({
    queryKey: ["myBookings", selectedDate, user?.email],
    queryFn: () => base44.entities.Booking.filter({ session_date: selectedDate, student_email: user?.email, status: "confirmada" }),
    enabled: !!user?.email
  });

  const { data: myWaitlist = [] } = useQuery({
    queryKey: ["myWaitlist", selectedDate, user?.email],
    queryFn: () => base44.entities.WaitlistEntry.filter({ session_date: selectedDate, student_email: user?.email }),
    enabled: !!user?.email
  });

  const sortedSessions = useMemo(() => [...sessions].sort((a, b) => (a.time || "").localeCompare(b.time || "")), [sessions]);
  const bookingCountMap = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {map[b.session_id] = (map[b.session_id] || 0) + 1;});
    return map;
  }, [bookings]);
  const bookingsBySession = useMemo(() => {
    const map = {};
    bookings.forEach((b) => {
      if (!map[b.session_id]) map[b.session_id] = [];
      map[b.session_id].push(b);
    });
    return map;
  }, [bookings]);
  const waitlistBySession = useMemo(() => {
    const map = {};
    allWaitlist.forEach((w) => {
      if (!map[w.session_id]) map[w.session_id] = [];
      map[w.session_id].push(w);
    });
    return map;
  }, [allWaitlist]);
  const myBookingMap = useMemo(() => {
    const map = {};
    myBookings.forEach((b) => {map[b.session_id] = b;});
    return map;
  }, [myBookings]);
  const myWaitlistMap = useMemo(() => {
    const map = {};
    myWaitlist.forEach((w) => {map[w.session_id] = w;});
    return map;
  }, [myWaitlist]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["bookings"] });
    queryClient.invalidateQueries({ queryKey: ["myBookings"] });
    queryClient.invalidateQueries({ queryKey: ["myWaitlist"] });
    queryClient.invalidateQueries({ queryKey: ["allWaitlist"] });
    queryClient.invalidateQueries({ queryKey: ["adminSessionWaitlist"] });
    queryClient.invalidateQueries({ queryKey: ["userCredits"] }); // sincroniza CreditBanner e Profile
    queryClient.invalidateQueries({ queryKey: ["myProfile"] });
  };

  const handleBook = async (session) => {
    if (isPaused && !isTeacher) {
      toast.error("Seu plano está pausado. Fale com o estúdio para reativar.", { duration: 5000 });
      return;
    }
    setLoadingSession(session.id);
    try {
      const closures = await base44.entities.Holiday.list();
      if (closuresOnDate(closures, selectedDate).length) {
        await queryClient.invalidateQueries({ queryKey: ["holidays"] });
        toast.error("O estúdio está fechado nesta data.");
        setLoadingSession(null);
        return;
      }
      // Buscar créditos FRESCOS do banco antes de qualquer operação
      const [latestUser] = await base44.entities.User.filter({ email: user?.email }, "-created_date", 1);
      const currentCredits = getCredits(latestUser);

      const isFree = session.is_free === true || isTeacher;
      if (isTeacher) {
        // Professora: acesso livre e gratuito, só depois que a marcação das alunas fecha.
        const studioSettings = await getStudioSettings();
        const minHours = parseInt(studioSettings.booking_min_hours || "4", 10);
        const [h, m] = (session.time || "00:00").split(":").map(Number);
        const diffMs = new Date(`${selectedDate}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`) - new Date();
        if (diffMs > minHours * 60 * 60 * 1000) {
          toast.error(`Vaga para professora libera ${minHours}h antes da aula.`, { duration: 5000 });
          setLoadingSession(null);
          return;
        }
        if (diffMs <= 0) {
          toast.error("Esta aula já começou.");
          setLoadingSession(null);
          return;
        }
        if ((bookingCountMap[session.id] || 0) < 2) {
          toast.error("Aula cancelada por não atingir o número mínimo de 2 alunas.", { duration: 5000 });
          setLoadingSession(null);
          return;
        }
      } else if (user?.role !== "admin") {
        if (!isFree && currentCredits <= 0) {
          toast.error("Você não tem créditos disponíveis. Entre em contato para renovar seu plano.", { duration: 5000 });
          setLoadingSession(null);
          return;
        }
        if (!isDateAllowed(selectedDate)) {
          toast.error("Esta data está fora do período do seu plano. Renove seu plano para continuar reservando!", { duration: 5000 });
          setLoadingSession(null);
          return;
        }
        // Verificar antecedência mínima para marcar
        const studioSettings = await getStudioSettings();
        const minHours = parseInt(studioSettings.booking_min_hours || "4", 10);
        const [h, m] = (session.time || "00:00").split(":").map(Number);
        const classDateTime = new Date(`${selectedDate}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`);
        const diffMs = classDateTime - new Date();
        if (diffMs <= minHours * 60 * 60 * 1000) {
          toast.error(`Agendamento não permitido: faltam menos de ${minHours} hora${minHours !== 1 ? "s" : ""} para a aula.`, { duration: 5000 });
          setLoadingSession(null);
          return;
        }
      }

      // Optimistic update: update myBookings cache immediately
      queryClient.setQueryData(
        ["myBookings", selectedDate, user?.email],
        (prev) => [...(prev || []), { 
          id: `temp-${Date.now()}`,
          session_id: session.id,
          session_date: selectedDate,
          session_time: session.time,
          class_type_name: session.class_type_name,
          student_name: user?.full_name || "",
          student_email: user?.email,
          status: "confirmada"
        }]
      );

      // Optimistic update: update user credits cache
      queryClient.setQueryData(
        ["userCredits", user?.email],
        (prev) => prev ? { ...prev, data: { ...(prev.data || {}), credits: isFree ? currentCredits : currentCredits - 1 } } : null
      );

      // Then actually create the booking
      const newBooking = await base44.entities.Booking.create({
        session_id: session.id,
        session_date: selectedDate,
        session_time: session.time,
        class_type_name: session.class_type_name,
        student_name: user?.full_name || "",
        student_email: user?.email,
        status: "confirmada"
      });

      // The database debits within the booking transaction.

      // Update bookings list with actual booking
      queryClient.setQueryData(
        ["bookings", selectedDate],
        (prev) => [...(prev || []), newBooking]
      );

      invalidate();
      toast.success(isTeacher ? "Vaga reservada! 💙" : isFree ? "Aula gratuita reservada! Seus créditos continuam intactos. 🎁" : `Aula reservada! Créditos restantes: ${user?.role !== "admin" ? currentCredits - 1 : "∞"}`);
      // Notificar admins com data em formato brasileiro
      const dataBR = formatSafe(selectedDate, "dd/MM/yyyy");
      const admins = await base44.entities.User.filter({ role: "admin" });
      for (const admin of admins) {
        createNotification({
          user_email: admin.email,
          type: "booking_made",
          title: `${user?.full_name || user?.email} reservou uma aula`,
          message: `${session.class_type_name} — ${dataBR} às ${session.time}`,
          link: `/admin?aba=presencas&data=${selectedDate}`,
          actor_name: user?.full_name || user?.email
        });
      }
    } catch (err) {
      toast.error("Erro ao reservar aula: " + (err?.message || ""));
      invalidate();
    }
    setLoadingSession(null);
  };

  const handleCancel = async (session) => {
    const booking = myBookingMap[session.id];
    if (!booking) return;

    // Verificar janela de cancelamento
    const studioSettings = await getStudioSettings();
    const cancelMinHours = parseInt(studioSettings.cancel_min_hours || "4", 10);
    const [h, m] = (session.time || "00:00").split(":").map(Number);
    const classDateTime = new Date(`${selectedDate}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`);
    const diffMs = classDateTime - new Date();
    if (!isTeacher && diffMs <= cancelMinHours * 60 * 60 * 1000 && diffMs > 0) {
      toast.error(`Cancelamento não permitido: faltam menos de ${cancelMinHours} hora${cancelMinHours !== 1 ? "s" : ""} para a aula.`, { duration: 5000 });
      return;
    }
    if (diffMs <= 0) {
      toast.error("Esta aula já passou, não é possível cancelar.", { duration: 5000 });
      return;
    }

    setLoadingSession(session.id);
    try {
      // Buscar créditos frescos do banco
      const [latestUser] = await base44.entities.User.filter({ email: user?.email }, "-created_date", 1);
      const currentCredits = getCredits(latestUser);

      // Optimistic update: remove booking from cache and restore credits
      queryClient.setQueryData(
        ["myBookings", selectedDate, user?.email],
        (prev) => (prev || []).filter(b => b.id !== booking.id)
      );

      // Optimistic update: update user credits cache
      queryClient.setQueryData(
        ["userCredits", user?.email],
        (prev) => prev ? { ...prev, data: { ...(prev.data || {}), credits: (session.is_free || booking.credit_debited === false) ? currentCredits : currentCredits + 1 } } : null
      );

      // Actually cancel the booking
      await base44.entities.Booking.update(booking.id, { status: "cancelada" });
      
      // The database refunds within the cancellation transaction.

      // Promove próxima da fila de espera (se houver)
      await promoteFromWaitlist({
        session_id: session.id,
        session_date: selectedDate,
        cancelled_booking_id: booking.id,
      });

      invalidate();
      toast.success("Reserva cancelada! Crédito devolvido.");
      // Notificar admins com data em formato brasileiro
      const dataBR = formatSafe(selectedDate, "dd/MM/yyyy");
      const admins = await base44.entities.User.filter({ role: "admin" });
      for (const admin of admins) {
        createNotification({
          user_email: admin.email,
          type: "booking_cancelled",
          title: `${user?.full_name || user?.email} cancelou uma aula`,
          message: `${session.class_type_name} — ${dataBR} às ${session.time}`,
          link: `/admin?aba=presencas&data=${selectedDate}`,
          actor_name: user?.full_name || user?.email
        });
      }
    } catch (err) {
      toast.error("Erro ao cancelar: " + (err?.message || ""));
      invalidate();
    }
    setLoadingSession(null);
  };

  const handleJoinWaitlist = async (session) => {
    if (isPaused) {
      toast.error("Seu plano está pausado. Fale com o estúdio para reativar.", { duration: 5000 });
      return;
    }
    setLoadingSession(session.id);
    try {
      const closures = await base44.entities.Holiday.list();
      if (closuresOnDate(closures, selectedDate).length) {
        await queryClient.invalidateQueries({ queryKey: ["holidays"] });
        toast.error("O estúdio está fechado nesta data.");
        return;
      }
      const [latestUser] = await base44.entities.User.filter({ email: user?.email }, "-created_date", 1);
      const currentCredits = getCredits(latestUser);
      if (user?.role !== "admin" && !session.is_free && currentCredits < 1) {
        toast.error("Você não tem créditos disponíveis para entrar na fila de espera.", { duration: 5000 });
        return;
      }
      if (user?.role !== "admin" && !isDateAllowed(selectedDate)) {
        toast.error("Esta data está fora do período do seu plano. Renove seu plano para continuar reservando!", { duration: 5000 });
        return;
      }
      const entry = await base44.entities.WaitlistEntry.create({
        session_id: session.id,
        session_date: selectedDate,
        session_time: session.time,
        class_type_name: session.class_type_name,
        student_name: user?.full_name || "",
        student_email: user?.email,
      });
      invalidate();
      toast.success(session.is_free ? "Você entrou na fila de espera! Aula gratuita: nenhum crédito foi usado." : `Você entrou na fila de espera! O crédito ficou reservado. Restantes: ${user?.role !== "admin" ? currentCredits - 1 : "∞"}`);
      try { await notifyWaitlistEntered({ data: { entryId: entry.id } }); }
      catch { toast.error("Você está na fila, mas o aviso não pôde ser enviado."); }
    } catch (error) {
      toast.error(error?.message || "Erro ao entrar na fila");
    } finally {
      setLoadingSession(null);
    }
  };

  const handleLeaveWaitlist = async (session) => {
    const entry = myWaitlistMap[session.id];
    if (!entry) return;
    setLoadingSession(session.id);
    try {
      const { data: balance, error } = await supabase.rpc("leave_waitlist", { _entry_id: entry.id });
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ["userCredits"] });
      invalidate();
      toast.success(`Você saiu da fila de espera e o crédito foi devolvido. Créditos: ${balance ?? ""}`);
    } catch (error) {
      toast.error(error?.message || "Erro ao sair da fila");
    }
    setLoadingSession(null);
  };

  // Calendário mini
  const renderCalendar = () => {
    const monthStart = startOfMonth(calendarMonth);
    const monthEnd = endOfMonth(calendarMonth);
    const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
    const days = [];
    let cur = calStart;
    while (cur <= calEnd) {
      days.push(cur);
      cur = addDays(cur, 1);
    }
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
          {dayNames.map((d) =>
          <div key={d} className="text-center text-[10px] font-medium text-muted-foreground py-1">{d}</div>
          )}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {days.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const isCurrentMonth = isSameMonth(day, calendarMonth);
            const isSelected = dateStr === selectedDate;
            const isToday = isSameDay(day, today);
            const allowed = isDateAllowed(dateStr);
            const isPast = day < today && !isToday;

            return (
              <button
                key={dateStr}
                onClick={() => {
                  if (!allowed || !isCurrentMonth) return;
                  setSelectedDate(dateStr);
                  setWeekAnchor(day); // ancora a semana no dia clicado
                  setCalendarOpen(false);
                }}
                disabled={!allowed || !isCurrentMonth}
                className={`aspect-square rounded-lg text-xs font-medium transition-colors flex items-center justify-center
                  ${!isCurrentMonth ? "opacity-0 pointer-events-none" : ""}
                  ${isSelected ? "bg-primary text-primary-foreground" : ""}
                  ${!isSelected && isToday ? "bg-primary/10 text-primary font-bold" : ""}
                  ${!isSelected && !isToday && allowed && isCurrentMonth ? "hover:bg-muted" : ""}
                  ${(!allowed || isPast) && !isSelected && isCurrentMonth ? "opacity-30 cursor-not-allowed" : ""}
                `}>
                
                {format(day, "d")}
              </button>);

          })}
        </div>
        {planDates.min &&
        <p className="text-[10px] text-muted-foreground mt-2 text-center">
            Plano válido: {formatSafe(planDates.min, "dd/MM")} até {formatSafe(planDates.max, "dd/MM")}
          </p>
        }
      </div>);

  };

  const formattedDate = formatSafe(selectedDate, "EEEE, d 'de' MMMM", { locale: ptBR });

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sessions"] }),
      queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      queryClient.invalidateQueries({ queryKey: ["myBookings"] }),
      queryClient.invalidateQueries({ queryKey: ["userCredits"] }),
    ]);
    setIsRefreshing(false);
  };

  const { containerRef, isPulling } = usePullToRefresh(handleRefresh);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <RaissaBlobs variant="minimal" />
      <div
        ref={containerRef}
        className="relative max-w-4xl mx-auto px-4 sm:px-6 overflow-y-auto transition-transform"
        style={{
          transform: isPulling ? "translateY(20px)" : "translateY(0)",
        }}
      >
        {isPulling && (
          <div className="flex justify-center mb-4">
            <RefreshCw className={`h-5 w-5 text-primary transition-transform ${isRefreshing ? "animate-spin" : ""}`} />
          </div>
        )}

        <SectionHeader
          eyebrow="Sua semana"
          title="Agendar Aulas"
          goldWord="Aulas"
          subtitle={isTeacher ? "Acompanhe as turmas e reserve vagas que sobrarem depois que a marcação fechar." : "Selecione o dia e reserve sua vaga."}
        />


      {isPaused && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-900/10 dark:border-amber-800 p-4 text-center">
          <p className="font-heading font-bold text-amber-700 dark:text-amber-400">Plano pausado</p>
          <p className="text-sm text-amber-600/90 mt-1">
            Suas reservas estão bloqueadas{pausedAt ? ` desde ${formatSafe(pausedAt, "dd/MM/yyyy")}` : ""}. Os dias pausados serão somados na validade quando o plano voltar.
          </p>
        </div>
      )}

      {!isTeacher && <CreditBanner />}

      {/* Seletor de data com calendário */}
      <div className="relative mb-4">
        <button
          onClick={() => setCalendarOpen((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 rounded-xl bg-muted/40 border border-border hover:border-primary/50 transition-colors">
          
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium capitalize">{formattedDate}</span>
          </div>
          <ChevronRight className={`h-4 w-4 text-muted-foreground transition-transform ${calendarOpen ? "rotate-90" : ""}`} />
        </button>

        {calendarOpen &&
        <>
            <div className="fixed inset-0 z-40" onClick={() => setCalendarOpen(false)} />
            {renderCalendar()}
          </>
        }
      </div>

      <DaySelector
        selectedDate={selectedDate}
        onSelectDate={(dateStr) => setSelectedDate(dateStr)}
        weekAnchor={weekAnchor}
        onWeekChange={(newAnchor) => setWeekAnchor(newAnchor)} />
      

      <div className="space-y-3 mt-4">
        {isHoliday ? <ClosureNotice closure={holidayRecord} /> :
        loadingClosures || loadingSessions || loadingBookings ?
        Array(3).fill(0).map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />) :
        sortedSessions.length === 0 ?
        <div className="text-center py-16 text-muted-foreground">
            <CalendarDays className="h-10 w-10 mx-auto mb-4 opacity-30" />
            <p className="font-medium">Nenhuma aula neste dia</p>
          </div> :

        sortedSessions.map((session) =>
        <SessionCard
          key={session.id}
          session={session}
          sessionDate={selectedDate}
          bookingCount={bookingCountMap[session.id] || 0}
          sessionBookings={bookingsBySession[session.id] || []}
          sessionWaitlist={waitlistBySession[session.id] || []}
          isBooked={!!myBookingMap[session.id]}
          waitlistPosition={myWaitlistMap[session.id]?.position ?? null}
          onBook={() => handleBook(session)}
          onCancel={() => handleCancel(session)}
          onJoinWaitlist={() => handleJoinWaitlist(session)}
          onLeaveWaitlist={() => handleLeaveWaitlist(session)}
          isLoading={loadingSession === session.id}
          teacherMode={isTeacher}
          hasCredits={isTeacher || hasCredits || session.is_free === true}
          bookingMinHours={bookingMinHours}
          cancelMinHours={cancelMinHours}
          paused={isPaused} />

          )
        }
        </div>
      </div>
    </div>);


}