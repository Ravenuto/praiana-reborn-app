import React, { useState, useEffect, useRef } from "react";
import { base44, ADMIN_EMAIL } from "@/api/base44Client";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Calendar } from "@/components/ui/calendar";
import { Skeleton } from "@/components/ui/skeleton";
import { UserPlus, Mail, Loader2, ShieldCheck, KeyRound, Sparkles, Plus, Minus, Trash2, Pencil, Search, ChevronDown, ChevronUp, DollarSign, Pause, Play, RefreshCw, History } from "lucide-react";
import PaymentHistoryDialog from "@/components/admin/PaymentHistoryDialog";
import RenewPlanDialog from "@/components/admin/RenewPlanDialog";
import CreditHistoryDialog from "@/components/admin/CreditHistoryDialog";
import VacationExtensionDialog from "@/components/admin/VacationExtensionDialog";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { addDaysISO, getDurationDays, daysLeft, durationLabel, getInstallments, planEndDate } from "@/lib/planDuration";
import { pausedDays, pauseToday, daysBetweenISO, isPlanPaused, isPauseScheduled } from "@/lib/planPause";
import { promoteFromWaitlist } from "@/lib/waitlist";
import { rateFor } from "@/lib/classesTaught";
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const safeFormat = (value, fmt, opts) => {
  if (!value) return "—";
  const s = String(value);
  const d = new Date(s.length === 10 ? s + "T12:00:00" : s);
  if (isNaN(d.getTime())) return "—";
  try { return format(d, fmt, opts); } catch { return "—"; }
};

const EMPTY_MANUAL = { name: "", email: "", phone: "", birth_date: "", plan: "4_aulas", credits: 4, total_received: "", plan_start_date: "" };

export default function ManageStudents() {
  const queryClient = useQueryClient();
  const [manualDialog, setManualDialog] = useState(false);
  const [manualForm, setManualForm] = useState(EMPTY_MANUAL);
  const [savingManual, setSavingManual] = useState(false);
  const [creditDialog, setCreditDialog] = useState(null);
  const [creditHistory, setCreditHistory] = useState(null);
  const [creditValue, setCreditValue] = useState(0);
  const [savingCredit, setSavingCredit] = useState(false);
  const [editDialog, setEditDialog] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("todas");
  const [expandedId, setExpandedId] = useState(null);
  const [paymentDialog, setPaymentDialog] = useState(null);
  const [deletingStudent, setDeletingStudent] = useState(null);
  const [adminDialog, setAdminDialog] = useState(false);
  const [adminForm, setAdminForm] = useState({ name: "", email: "" });
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [teacherDialog, setTeacherDialog] = useState(false);
  const [teacherForm, setTeacherForm] = useState({ name: "", email: "", rate: "40,00" });
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [sendingLinkId, setSendingLinkId] = useState(null);
  const [staffEdit, setStaffEdit] = useState(null);
  const [savingStaff, setSavingStaff] = useState(false);
  const [pausingId, setPausingId] = useState(null);
  const [renewTarget, setRenewTarget] = useState(null);
  const [pauseTarget, setPauseTarget] = useState(null);
  const [pauseStart, setPauseStart] = useState("");
  const [pauseUntil, setPauseUntil] = useState("");
  const [vacationOpen, setVacationOpen] = useState(false);


  const { data: plans = [] } = useQuery({
    queryKey: ["studioPlans"],
    queryFn: () => base44.entities.StudioPlan.filter({ is_active: true }),
  });

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["allUsers"],
    queryFn: async () => {
      const allUsers = await base44.entities.User.list();
      // Flatten data field so a aluna ative apareça com os campos esperados
      const normalUsers = allUsers.map((u) => ({
        ...u,
        ...(u.data || {}),
      }));
      return normalUsers;
    },
  });

  const { data: teacherRates = [] } = useQuery({
    queryKey: ["teacherRates", null],
    queryFn: async () => {
      const { data, error } = await supabase.from("financial_forecast_entries").select("*").eq("kind", "teacher_rate");
      if (error) throw error;
      return data || [];
    },
  });
  const ownerId = users.find((u) => (u.email || "").toLowerCase() === ADMIN_EMAIL)?.id;
  const teacherRate = (t) => rateFor(t.id, ownerId, teacherRates);

  const planInfo = Object.fromEntries(
    plans.map((p) => [p.key, { label: p.label, credits: p.credits }])
  );

  const students = users.filter((u) => u.role !== "admin" && u.role !== "teacher" && u.is_teacher !== true);
  const admins = users.filter((u) => u.role === "admin" || u.is_admin === true).sort((a, b) => (a.full_name || a.email || "").trim().localeCompare((b.full_name || b.email || "").trim(), "pt-BR", { sensitivity: "base" }));
  const teachers = users.filter((u) => u.role === "teacher" || u.is_teacher === true).sort((a, b) => (a.full_name || a.email || "").trim().localeCompare((b.full_name || b.email || "").trim(), "pt-BR", { sensitivity: "base" }));

  const filtered = students.filter((s) => {
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      (s.full_name || "").toLowerCase().includes(q) ||
      (s.email || "").toLowerCase().includes(q);
    const matchStatus =
      filterStatus === "todas" ||
      (filterStatus === "ativas" && s.is_active !== false) ||
      (filterStatus === "inativas" && s.is_active === false);
    return matchSearch && matchStatus;
  }).sort((a, b) =>
    (a.full_name || a.email || "").trim().localeCompare((b.full_name || b.email || "").trim(), "pt-BR", { sensitivity: "base" })
  );

  const handleSaveManual = async () => {
    if (!manualForm.name || !manualForm.email) return toast.error("Nome e email são obrigatórios");
    if (!manualForm.email.includes("@")) return toast.error("Email inválido");
    setSavingManual(true);
    try {
      const email = manualForm.email.trim().toLowerCase();
      const existingUsers = await base44.entities.User.filter({ email });
      if (existingUsers.length > 0) {
        toast.error("Já existe uma aluna com este email.");
        setSavingManual(false);
        return;
      }

      const selectedPlan = plans.find((p) => p.key === manualForm.plan);
      const startISO = manualForm.plan_start_date || format(new Date(), "yyyy-MM-dd");
      const multiMonth = getInstallments(selectedPlan) > 1;
      const totalReceived = Number(String(manualForm.total_received).replace(",", "."));
      if (multiMonth && (!String(manualForm.total_received).trim() || !Number.isFinite(totalReceived) || totalReceived < 0)) {
        toast.error("Informe o total recebido pelo plano.");
        setSavingManual(false);
        return;
      }

      const created = await base44.entities.User.create({
        full_name: manualForm.name,
        email,
        role: "user",
        is_admin: false,
        is_active: true,
        must_change_password: true,
        plan_status: "active",
        plan_start_date: startISO,
        plan_end_date: planEndDate(startISO, selectedPlan),
        data: {
          full_name: manualForm.name,
          phone: manualForm.phone,
          birth_date: manualForm.birth_date,
          plan: manualForm.plan,
          credits: manualForm.credits,
          plan_start_date: startISO,
          plan_end_date: planEndDate(startISO, selectedPlan),
        },
      });

      if (multiMonth) {
        const { error: allocationError } = await supabase.from("financial_forecast_entries").upsert({
          student_id: created.id, kind: "allocation", month: `${startISO.slice(0, 7)}-01`,
          amount_cents: Math.round(totalReceived * 100), installments: getInstallments(selectedPlan), plan_key: selectedPlan.key,
        }, { onConflict: "student_id,kind,month" });
        if (allocationError) toast.error("Aluna cadastrada, mas o valor não entrou no controle mensal. Confira na aba Controle mensal.");
        else queryClient.invalidateQueries({ queryKey: ["financialForecastEntries"] });
      }

      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      toast.success(`Aluna cadastrada. Convite solicitado para ${created.email}.`);
      setManualDialog(false);
      setManualForm(EMPTY_MANUAL);
    } catch (err) {
      console.error("Erro ao cadastrar aluna:", err);
      toast.error("Erro ao cadastrar: " + (err?.message || "tente novamente"));
    }
    setSavingManual(false);
  };

  const handleResetPassword = async (student) => {
    if (sendingLinkId) return;
    const pending = student.must_change_password === true;
    const message = pending
      ? `Reenviar o convite para ${student.email}? Se ela já aceitou o convite, receberá um link para criar uma nova senha.`
      : `Enviar um link para ${student.email} criar uma nova senha? A senha atual continuará funcionando até ela concluir a alteração.`;
    if (!window.confirm(message)) return;
    setSendingLinkId(student.id);
    try {
      const result = await base44.auth.sendPasswordLink(student.id);
      toast.success(result.kind === 'invite'
        ? `Convite reenviado para ${student.email}.`
        : `Link para criar uma nova senha enviado para ${student.email}.`);
    } catch (err) {
      toast.error("Não foi possível enviar o e-mail: " + (err?.message || "tente novamente"));
    } finally {
      setSendingLinkId(null);
    }
  };

  const handleAddAdmin = async () => {
    const email = (adminForm.email || "").trim().toLowerCase();
    if (!adminForm.name || !email.includes("@")) return toast.error("Nome e email válidos são obrigatórios");
    setSavingAdmin(true);
    try {
      const existing = await base44.entities.User.filter({ email });
      if (existing.length > 0) {
        await base44.entities.User.update(existing[0].id, { role: "admin", is_admin: true });
        toast.success("Acesso de administrador concedido.");
      } else {
        const created = await base44.entities.User.create({
          full_name: adminForm.name,
          email,
          role: "admin",
          is_admin: true,
          is_active: true,
          must_change_password: true,
        });
        toast.success(`Administrador criado. Convite solicitado para ${created.email}.`);
      }
      setAdminForm({ name: "", email: "" });
      setAdminDialog(false);
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    } catch (err) {
      toast.error("Erro ao cadastrar administrador: " + (err?.message || ""));
    }
    setSavingAdmin(false);
  };

  const handleRemoveAdmin = async (admin) => {
    if ((admin.email || "").toLowerCase() === ADMIN_EMAIL) return;
    if (!window.confirm(`Remover o acesso de administrador de ${admin.full_name || admin.email}?`)) return;
    try {
      await base44.entities.User.update(admin.id, { role: "user", is_admin: false });
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      toast.success("Acesso de administrador removido.");
    } catch {
      toast.error("Erro ao remover acesso");
    }
  };

  const handleAddTeacher = async () => {
    const email = (teacherForm.email || "").trim().toLowerCase();
    if (!teacherForm.name || !email.includes("@")) return toast.error("Nome e email válidos são obrigatórios");
    const rateCents = Math.round(Number(String(teacherForm.rate || "40").replace(",", ".")) * 100);
    if (!Number.isFinite(rateCents) || rateCents < 0) return toast.error("Valor da hora/aula inválido");
    setSavingTeacher(true);
    try {
      const existing = await base44.entities.User.filter({ email });
      let teacherId = existing[0]?.id;
      if (existing.length > 0) {
        await base44.entities.User.update(existing[0].id, { role: "teacher", is_teacher: true, is_active: true });
        toast.success("Acesso de professora concedido.");
      } else {
        const created = await base44.entities.User.create({
          full_name: teacherForm.name,
          email,
          role: "teacher",
          is_teacher: true,
          is_active: true,
          must_change_password: true,
          data: { full_name: teacherForm.name },
        });
        teacherId = created.id;
        toast.success(`Professora cadastrada. Convite solicitado para ${created.email}.`);
      }
      if (teacherId) {
        const { error: rateError } = await supabase.from("financial_forecast_entries").upsert(
          { student_id: teacherId, kind: "teacher_rate", month: "2000-01-01", amount_cents: rateCents, installments: 1, plan_key: "" },
          { onConflict: "student_id,kind,month" },
        );
        if (rateError) toast.error("Professora salva, mas o valor da hora/aula não foi gravado.");
        queryClient.invalidateQueries({ queryKey: ["teacherRates"] });
      }
      setTeacherForm({ name: "", email: "", rate: "40,00" });
      setTeacherDialog(false);
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["teachersList"] });
    } catch (err) {
      toast.error("Erro ao cadastrar professora: " + (err?.message || ""));
    }
    setSavingTeacher(false);
  };

  const handleRemoveTeacher = async (teacher) => {
    const alsoAdmin = teacher.role === "admin" || teacher.is_admin === true;
    if (!window.confirm(`Remover o acesso de professora de ${teacher.full_name || teacher.email}?`)) return;
    try {
      if (alsoAdmin) {
        await base44.entities.User.update(teacher.id, { role: "admin", is_admin: true, is_teacher: false });
      } else {
        await base44.entities.User.delete(teacher.id);
      }
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["teachersList"] });
      toast.success("Professora removida.");
    } catch {
      toast.error("Erro ao remover professora");
    }
  };

  const handleSaveStaff = async () => {
    if (!staffEdit) return;
    const name = (staffEdit.full_name || "").trim();
    if (!name) return toast.error("Informe o nome");
    setSavingStaff(true);
    try {
      let rateCents = null;
      if (staffEdit.rate != null) {
        rateCents = Math.round(Number(String(staffEdit.rate).replace(",", ".")) * 100);
        if (!String(staffEdit.rate).trim() || !Number.isFinite(rateCents) || rateCents < 0) {
          setSavingStaff(false);
          return toast.error("Valor da hora/aula inválido");
        }
      }
      await base44.entities.User.update(staffEdit.id, {
        full_name: name,
        data: { full_name: name },
      });
      if (rateCents !== null) {
        const { error: rateError } = await supabase.from("financial_forecast_entries").upsert(
          { student_id: staffEdit.id, kind: "teacher_rate", month: "2000-01-01", amount_cents: rateCents, installments: 1, plan_key: "" },
          { onConflict: "student_id,kind,month" },
        );
        if (rateError) throw rateError;
        queryClient.invalidateQueries({ queryKey: ["teacherRates"] });
      }
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["teachersList"] });
      setStaffEdit(null);
      toast.success(rateCents !== null ? "Dados da professora atualizados." : "Nome atualizado.");
    } catch {
      toast.error("Erro ao salvar");
    }
    setSavingStaff(false);
  };

  const handlePlanChange = async (student, plan) => {
    const selectedPlan = plans.find((p) => p.key === plan);
    let amountCents = null;
    if (getInstallments(selectedPlan) > 1) {
      const entered = window.prompt(`Total recebido pelo plano de ${student.full_name || student.email} (R$):`, String(selectedPlan?.price_value || ""));
      if (entered === null) return;
      const amount = Number(entered.replace(",", "."));
      if (!entered.trim() || !Number.isFinite(amount) || amount < 0) return toast.error("Informe um valor válido.");
      amountCents = Math.round(amount * 100);
    }
    const credits = selectedPlan?.credits || 4;
    {
      const [freshUser] = await base44.entities.User.filter({ email: student.email }, "-created_date", 1);
      if (freshUser) {
        const cleanData = Object.fromEntries(
          Object.entries(freshUser.data || {}).filter(([k]) => k !== 'data')
        );
        const startISO = format(new Date(), "yyyy-MM-dd");
        await base44.entities.User.update(freshUser.id, {
          plan_start_date: startISO,
          plan_end_date: planEndDate(startISO, selectedPlan),
          data: {
            ...cleanData,
            plan,
            credits,
            _reset_plan_credits: true,
            plan_start_date: startISO,
            plan_end_date: planEndDate(startISO, selectedPlan),
          }
        });
        if (amountCents !== null) {
          const { error } = await supabase.from("financial_forecast_entries").upsert({
            student_id: freshUser.id, kind: "allocation", month: `${startISO.slice(0, 7)}-01`,
            amount_cents: amountCents, installments: getInstallments(selectedPlan), plan_key: selectedPlan.key,
          }, { onConflict: "student_id,kind,month" });
          if (error) toast.error("Plano alterado, mas o valor não entrou no controle mensal.");
          else queryClient.invalidateQueries({ queryKey: ["financialForecastEntries"] });
        }
      }
    }
    queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    queryClient.invalidateQueries({ queryKey: ["userCredits", student.email] });
    toast.success("Plano atualizado! Créditos resetados para " + credits);
  };

  const handleSaveCredits = async () => {
    if (!creditDialog || savingCredit) return;
    setSavingCredit(true);
    const student = creditDialog.student;
    try {
      const { data: balance, error } = await supabase.rpc("admin_adjust_student_credits", {
        _student_id: student.id,
        _delta: creditValue,
      });
      if (error) throw error;
      ["allUsers", "userCredits", "myProfile", "myBookings", "sessions", "creditHistory"].forEach((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }));
      toast.success(`Créditos atualizados! Saldo: ${balance}.`);
      setCreditDialog(null);
      setCreditValue(0);
    } catch (err) {
      toast.error("Erro ao ajustar créditos: " + (err?.message || "Tente novamente."));
    } finally {
      setSavingCredit(false);
    }
  };

  const handleToggleActive = async (student) => {
    // Para usuários normais, apenas alterna o status
    const newStatus = student.is_active === false ? true : false;
    await base44.entities.User.update(student.id, {
      is_active: newStatus,
      data: { financial_inactive_from: newStatus ? null : new Date().toISOString().slice(0, 7) }
    });
    queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    toast.success(newStatus ? "Aluna ativada" : "Aluna desativada");
  };


  const handleDeleteStudent = async (student) => {
    if (!window.confirm(`Tem certeza que deseja deletar ${student.full_name || student.email}? Ela poderá se cadastrar novamente do zero.`)) {
      return;
    }
    setDeletingStudent(student.id);
    try {
      await base44.entities.User.delete(student.id);
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      toast.success("Aluna deletada com sucesso");
    } catch (err) {
      console.error(err);
      toast.error("Erro ao deletar aluna");
    }
    setDeletingStudent(null);
  };


  const doResume = async (student, { silent = false } = {}) => {
    const data = student.data || {};
    const startISO = data.plan_paused_at || student.plan_paused_at;
    const real = pausedDays(startISO);
    const credited = Number(data.plan_pause_credited_days ?? student.plan_pause_credited_days) || 0;
    const delta = real - credited;
    const currentEnd = student.plan_end_date || data.plan_end_date || new Date().toISOString().slice(0, 10);
    const nextEnd = delta !== 0 ? addDaysISO(currentEnd, delta) : currentEnd;
    const add = real;
    const pauseFields = {
      plan_paused: false,
      plan_paused_at: "",
      plan_pause_until: "",
      plan_pause_credited_days: 0,
      plan_paused_days: (Number(data.plan_paused_days ?? student.plan_paused_days) || 0) + real,
      plan_end_date: nextEnd,
    };
    setPausingId(student.id);
    try {
      await base44.entities.User.update(student.id, {
        ...pauseFields,
        data: { ...pauseFields },
      });
      try {
        await base44.entities.Notification.create({
          user_email: student.email,
          type: "plan_resumed",
          title: "Plano reativado 💙",
          message: add > 0
            ? `Seu plano voltou! Somamos ${add} dia${add !== 1 ? "s" : ""} na validade.`
            : "Seu plano voltou! Já pode reservar suas aulas.",
          link: "/agenda",
          read: false,
        });
      } catch { /* noop */ }
      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["userCredits"] });
      queryClient.invalidateQueries({ queryKey: ["myProfile"] });
      if (!silent) toast.success(add > 0 ? `Plano retomado. +${add} dia(s) na validade.` : "Plano retomado.");
    } catch {
      if (!silent) toast.error("Erro ao retomar o plano");
    }
    setPausingId(null);
  };

  const doPause = async (student, startISO, untilISO) => {
    const data = student.data || {};
    const scheduled = startISO > pauseToday();
    const expected = untilISO ? daysBetweenISO(startISO, untilISO) : 0;
    const currentEnd = student.plan_end_date || data.plan_end_date || "";
    const nextEnd = expected > 0 && currentEnd ? addDaysISO(currentEnd, expected) : currentEnd;
    const pauseFields = {
      plan_paused: true,
      plan_paused_at: startISO,
      plan_pause_until: untilISO || "",
      plan_pause_credited_days: expected,
      ...(nextEnd ? { plan_end_date: nextEnd } : {}),
    };
    setPausingId(student.id);
    try {
      await base44.entities.User.update(student.id, {
        ...pauseFields,
        data: { ...pauseFields },
      });

      // Cancela reservas futuras e libera as vagas (fila de espera)
      let cancelled = 0;
      try {
        const bookings = await base44.entities.Booking.filter({ student_email: student.email });
        const today = new Date().toISOString().slice(0, 10);
        const from = startISO > today ? startISO : today;
        const future = bookings.filter((b) => {
          const d = b.session_date || "";
          return d >= from && (!untilISO || d < untilISO) && b.status !== "cancelada";
        });
        for (const b of future) {
          await base44.entities.Booking.delete(b.id);
          cancelled += 1;
          await promoteFromWaitlist({
            session_id: b.session_id,
            session_date: b.session_date,
            cancelled_booking_id: b.id,
          });
        }
      } catch { /* noop */ }

      try {
        await base44.entities.Notification.create({
          user_email: student.email,
          type: "plan_paused",
          title: scheduled ? "Pausa agendada" : "Plano pausado",
          message: scheduled
            ? `Sua pausa começa em ${safeFormat(startISO, "dd/MM/yyyy")}${untilISO ? `, com retorno em ${safeFormat(untilISO, "dd/MM/yyyy")}` : ""}. Até lá, seu plano continua ativo.`
            : "Seu plano está pausado. Quando voltar, os dias parados serão somados na validade.",
          link: "/perfil",
          read: false,
        });
      } catch { /* noop */ }

      queryClient.invalidateQueries({ queryKey: ["allUsers"] });
      queryClient.invalidateQueries({ queryKey: ["myBookings"] });
      queryClient.invalidateQueries({ queryKey: ["sessions"] });
      const extra = expected > 0 && nextEnd
        ? ` +${expected} dia(s) na validade (até ${safeFormat(nextEnd, "dd/MM")}).`
        : "";
      toast.success(
        (scheduled ? "Pausa agendada." : "Plano pausado.") +
        (cancelled > 0 ? ` ${cancelled} reserva(s) no período da pausa cancelada(s).` : "") + extra
      );
    } catch {
      toast.error("Erro ao pausar o plano");
    }
    setPausingId(null);
  };

  const handleTogglePause = (student) => {
    if (student.is_invited) return;
    const data = student.data || {};
    const isPaused = data.plan_paused === true || student.plan_paused === true;
    if (isPaused) {
      doResume(student);
      return;
    }
    setPauseStart(pauseToday());
    setPauseUntil("");
    setPauseTarget(student);
  };

  // Retorno automático: se a previsão de retorno já chegou, retoma sozinho.
  const autoResumedRef = useRef(new Set());
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    const due = (users || []).filter((u) => {
      const d = { ...(u || {}), ...(u?.data || {}) };
      return d.plan_paused === true && d.plan_pause_until && String(d.plan_pause_until).slice(0, 10) <= today
        && !autoResumedRef.current.has(u.id);
    });
    if (!due.length) return;
    (async () => {
      for (const u of due) {
        autoResumedRef.current.add(u.id);
        // eslint-disable-next-line no-await-in-loop
        await doResume(u, { silent: true });
      }
      toast.success(`Plano retomado automaticamente para ${due.length} aluna(s).`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users]);




  const handleSaveEdit = async () => {
    if (!editDialog) return;
    const student = editDialog.student;

    if (editDialog.student.is_invited) {
      return toast.error("Não é possível editar convites pendentes");
    }
    const planChanged = editDialog.student.plan !== editDialog.originalPlan;
    const selectedPlan = plans.find((p) => p.key === editDialog.student.plan);
    let amountCents = null;
    if (planChanged && getInstallments(selectedPlan) > 1) {
      const entered = window.prompt(`Total recebido pelo plano de ${student.full_name || student.email} (R$):`, String(selectedPlan?.price_value || ""));
      if (entered === null) return;
      const amount = Number(entered.replace(",", "."));
      if (!entered.trim() || !Number.isFinite(amount) || amount < 0) return toast.error("Informe um valor válido.");
      amountCents = Math.round(amount * 100);
    }
    setSavingEdit(true);
    const previousStart = String(student.plan_start_date || "").slice(0, 7);
    const nextStart = String(editDialog.plan_start_date || "").slice(0, 7);
    if (!nextStart) {
      setSavingEdit(false);
      return toast.error("Informe a data de início do plano.");
    }
    await base44.entities.User.update(student.id, {
      full_name: editDialog.full_name,
      plan_start_date: editDialog.plan_start_date || null,
      plan_end_date: editDialog.plan_end_date || null,
      data: {
        full_name: editDialog.full_name,
        plan: student.plan,
        ...(planChanged ? { credits: student.credits, _reset_plan_credits: true } : {}),
        phone: editDialog.phone,
        birth_date: editDialog.birth_date,
        notes: editDialog.notes,
        plan_start_date: editDialog.plan_start_date,
        plan_end_date: editDialog.plan_end_date,
      }
    });
    if (amountCents === null && previousStart && nextStart && previousStart !== nextStart && getInstallments(selectedPlan) > 1) {
      const { data: existing, error: lookupError } = await supabase.from("financial_forecast_entries")
        .select("*").eq("student_id", student.id).eq("kind", "allocation").eq("month", `${previousStart}-01`).eq("plan_key", student.plan).maybeSingle();
      if (lookupError) toast.error("Não foi possível conferir a parcela anterior no controle mensal.");
      if (existing) {
        const { error: moveError } = await supabase.from("financial_forecast_entries")
          .update({ month: `${nextStart}-01` }).eq("id", existing.id);
        if (moveError) toast.error("A data mudou, mas a parcela não pôde ser transferida. Confira o controle mensal.");
        else queryClient.invalidateQueries({ queryKey: ["financialForecastEntries"] });
      }
    }
    if (amountCents !== null) {
      const start = (editDialog.plan_start_date || format(new Date(), "yyyy-MM-dd")).slice(0, 7);
      const { error } = await supabase.from("financial_forecast_entries").upsert({
        student_id: student.id, kind: "allocation", month: `${start}-01`,
        amount_cents: amountCents, installments: getInstallments(selectedPlan), plan_key: selectedPlan.key,
      }, { onConflict: "student_id,kind,month" });
      if (error) toast.error("Plano alterado, mas o valor não entrou no controle mensal.");
      else queryClient.invalidateQueries({ queryKey: ["financialForecastEntries"] });
    }
    queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    queryClient.invalidateQueries({ queryKey: ["userCredits"] });
    queryClient.invalidateQueries({ queryKey: ["myProfile"] });
    queryClient.invalidateQueries({ queryKey: ["myBookings"] });
    queryClient.invalidateQueries({ queryKey: ["sessions"] });
    toast.success("Dados salvos!");
    setSavingEdit(false);
    setEditDialog(null);
  };


  return (
    <div>
      {/* Cadastrar */}
      <div className="mb-6 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-medium flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-primary" /> Cadastrar nova aluna
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setManualDialog(true)} className="gap-2">
            <UserPlus className="h-4 w-4" /> Cadastro completo
          </Button>
          <Button variant="outline" onClick={() => setVacationOpen(true)} className="gap-2">
            <Pause className="h-4 w-4" /> Estender planos por férias
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-4">
        <div className="flex items-center gap-2 flex-1">
          <h3 className="font-heading text-lg font-semibold whitespace-nowrap">Alunas cadastradas</h3>
          <Badge variant="secondary">{filtered.length}</Badge>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Buscar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-28 h-8 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas</SelectItem>
              <SelectItem value="ativas">Ativas</SelectItem>
              <SelectItem value="inativas">Inativas</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        Array(3).fill(0).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl mb-3" />)
      ) : filtered.length === 0 ? (
        <p className="text-center text-muted-foreground py-10">Nenhuma aluna encontrada</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((student) => {
            const plan = student.plan || "4_aulas";
            const info = planInfo[plan] || planInfo["4_aulas"];
            const isActive = student.is_active !== false;
            const isExpanded = expandedId === student.id;
            const isPaused = isPlanPaused(student);
            const isScheduled = isPauseScheduled(student);
            const hasPause = (student.data?.plan_paused ?? student.plan_paused) === true;

            return (
              <div key={student.id} className="rounded-xl border border-border bg-card overflow-hidden">
                {/* Linha principal */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center text-primary font-bold text-base shrink-0 ${isActive ? "bg-primary/10" : "bg-muted"}`}>
                      {(student.full_name || student.email || "?")[0].toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-base truncate leading-tight">{student.full_name || <span className="text-muted-foreground italic text-sm">Sem nome</span>}</p>
                        {isActive && !isPaused && !student.is_invited && <Badge className="bg-green-100 text-green-700 border-0 text-xs">Ativa</Badge>}
                        {student.must_change_password && <Badge variant="secondary" className="text-xs">Aguardando senha</Badge>}
                        {!isActive && !student.is_invited && <Badge className="bg-red-100 text-red-700 border-0 text-xs">Inativa</Badge>}
                        {isPaused && !student.is_invited && (
                          <Badge className="bg-amber-100 text-amber-700 border-0 text-xs gap-1">
                            <Pause className="h-3 w-3" /> Pausada{pausedDays(student.data?.plan_paused_at || student.plan_paused_at) > 0 ? ` · ${pausedDays(student.data?.plan_paused_at || student.plan_paused_at)}d` : ""}
                          </Badge>
                        )}
                        {isScheduled && !student.is_invited && (
                          <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary text-xs gap-1 whitespace-normal">
                            <Pause className="h-3 w-3 shrink-0" /> Pausa agendada ({safeFormat(student.data?.plan_paused_at || student.plan_paused_at, "dd/MM")}{(student.data?.plan_pause_until || student.plan_pause_until) ? ` a ${safeFormat(student.data?.plan_pause_until || student.plan_pause_until, "dd/MM")}` : ""})
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{student.email}</p>
                      <div className="flex flex-wrap gap-x-3 gap-y-0 mt-0.5">
                        {student.phone && <p className="text-xs text-muted-foreground">{student.phone}</p>}
                        {student.plan_start_date && (
                          <p className="text-xs text-muted-foreground">
                            Plano desde {safeFormat(student.plan_start_date, "dd/MM/yyyy", { locale: ptBR })}
                          </p>
                        )}
                        {student.plan_end_date && (
                          <p className={`text-xs ${(daysLeft(student.plan_end_date) ?? 0) < 0 ? "text-red-600 font-medium" : "text-muted-foreground"}`}>
                            Válido até {safeFormat(student.plan_end_date, "dd/MM/yyyy", { locale: ptBR })}
                            {(daysLeft(student.plan_end_date) ?? 0) < 0 ? " (vencido)" : ""}
                          </p>
                        )}
                        {(student.credits != null) && !student.is_invited && (
                          <p className="text-xs text-muted-foreground">{student.credits} crédito{student.credits !== 1 ? "s" : ""}</p>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={plan} onValueChange={(v) => handlePlanChange(student, v)} disabled={student.is_invited}>
                      <SelectTrigger className="w-36 h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {plans.map((p) => (
                          <SelectItem key={p.key} value={p.key}>
                            {p.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      className="h-8 text-xs gap-1"
                      onClick={() => setRenewTarget(student)}
                      disabled={student.is_invited}
                    >
                      <RefreshCw className="h-3 w-3" /> Renovar
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs gap-1"
                      onClick={() => { setCreditDialog({ student }); setCreditValue(0); }}
                      disabled={student.is_invited}
                    >
                      <Plus className="h-3 w-3" />
                      {student.credits || 0} créditos
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="Histórico de créditos"
                      onClick={() => setCreditHistory(student)}
                      disabled={student.is_invited}
                    >
                      <History className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="Editar detalhes"
                      onClick={() => setEditDialog({ student, originalPlan: student.plan, full_name: student.full_name || "", phone: student.phone || "", birth_date: student.birth_date || "", notes: student.notes || "", plan_start_date: String(student.plan_start_date || "").slice(0, 10), plan_end_date: String(student.plan_end_date || "").slice(0, 10), daysToAdd: "" })}
                      disabled={student.is_invited}
                    >
                      <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="Histórico de pagamentos"
                      onClick={() => setPaymentDialog(student)}
                    >
                      <DollarSign className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title={student.must_change_password ? "Reenviar link para criar senha" : "Enviar link para criar nova senha"}
                      onClick={() => handleResetPassword(student)}
                      disabled={student.is_invited || sendingLinkId !== null}
                    >
                      {sendingLinkId === student.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title={isScheduled ? "Cancelar pausa agendada" : hasPause ? "Retomar plano" : "Pausar plano"}
                      onClick={() => handleTogglePause(student)}
                      disabled={student.is_invited || pausingId === student.id}
                    >
                      {pausingId === student.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : hasPause
                          ? <Play className="h-3.5 w-3.5 text-green-600" />
                          : <Pause className="h-3.5 w-3.5 text-amber-600" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="Deletar aluna"
                      onClick={() => handleDeleteStudent(student)}
                      disabled={deletingStudent === student.id}
                    >
                      {deletingStudent === student.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5 text-destructive" />}
                    </Button>
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : student.id)}
                      className="h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground"
                    >
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Detalhes expandidos */}
                {isExpanded && (
                  <div className="border-t border-border bg-muted/20 px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Telefone</p>
                      <p className="font-medium">{student.phone || "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Data de nascimento</p>
                      <p className="font-medium">
                        {safeFormat(student.birth_date, "dd/MM/yyyy")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Plano atual</p>
                      <Badge className={`${info.color} border-0 text-xs`}>{info.label}</Badge>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Créditos restantes</p>
                      <p className="font-medium">{student.credits || 0} aulas</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Início do plano</p>
                      <p className="font-medium">
                        {safeFormat(student.plan_start_date, "dd/MM/yyyy")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Válido até</p>
                      <p className={`font-medium ${student.plan_end_date && (daysLeft(student.plan_end_date) ?? 0) < 0 ? "text-red-600" : ""}`}>
                        {safeFormat(student.plan_end_date, "dd/MM/yyyy")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">Último pagamento</p>
                      <p className="font-medium">
                        {safeFormat(student.last_payment_date, "dd/MM/yyyy")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-1.5">Status</p>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={isActive}
                          onCheckedChange={() => handleToggleActive(student)}
                          disabled={student.is_invited}
                        />
                        <span className="text-xs">{student.is_invited ? "Inativa (convite pendente)" : isActive ? "Ativa" : "Inativa"}</span>
                      </div>
                    </div>
                    {student.notes && (
                      <div className="sm:col-span-3">
                        <p className="text-xs text-muted-foreground mb-0.5">Observações</p>
                        <p className="text-sm">{student.notes}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Administradores */}
      <div className="mt-10 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="font-medium flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" /> Administradores
          </h3>
          <Button size="sm" variant="outline" className="gap-2" onClick={() => setAdminDialog(true)}>
            <UserPlus className="h-4 w-4" /> Novo administrador
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          Quem estiver aqui entra pela opção "Sou administrador" no login. Ao cadastrar, a pessoa recebe um convite por e-mail para criar a senha.
        </p>
        <div className="space-y-2">
          {admins.map((a) => {
            const isMain = (a.email || "").toLowerCase() === ADMIN_EMAIL;
            return (
              <div key={a.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{a.full_name || "—"}</p>
                  <p className="text-xs text-muted-foreground truncate">{a.email}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isMain && <Badge variant="secondary" className="text-xs">Principal</Badge>}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    title="Editar nome"
                    onClick={() => setStaffEdit({ ...a, full_name: a.full_name || "" })}
                  >
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0"
                    title="Enviar link para redefinir senha"
                    onClick={() => handleResetPassword(a)}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                  {!isMain && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 p-0"
                      title="Remover acesso admin"
                      onClick={() => handleRemoveAdmin(a)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Dialog open={adminDialog} onOpenChange={setAdminDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Novo administrador</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input
                value={adminForm.name}
                onChange={(e) => setAdminForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome do professor(a) ou admin"
                className="w-full min-w-0"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input
                type="email"
                value={adminForm.email}
                onChange={(e) => setAdminForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="email@exemplo.com"
                className="w-full min-w-0"
              />
            </div>
            <Button className="w-full" onClick={handleAddAdmin} disabled={savingAdmin}>
              {savingAdmin ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cadastrar administrador"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Professores */}
      <div className="mt-6 p-4 rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="font-medium flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-accent" /> Professores
          </h3>
          <Button size="sm" variant="outline" className="gap-2" onClick={() => setTeacherDialog(true)}>
            <UserPlus className="h-4 w-4" /> Nova professora
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          A professora entra pela opção "Sou professora" no login. Ao cadastrar, ela recebe um convite por e-mail para criar a senha. Ela também aparece para escolher em Horários › Professora.
        </p>
        {teachers.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nenhuma professora cadastrada ainda.</p>
        ) : (
          <div className="space-y-2">
            {teachers.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/70 p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-sm font-medium truncate">{t.full_name || "—"}</p>
                    {(t.role === "admin" || t.is_admin === true) && (
                      <span className="shrink-0 rounded-full border border-border/70 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">
                        Admin
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{t.email}</p>
                  <p className="text-xs font-medium text-primary mt-0.5">{brl(teacherRate(t))} / aula</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Editar professora" onClick={() => setStaffEdit({ ...t, full_name: t.full_name || "", rate: (teacherRate(t) / 100).toFixed(2).replace(".", ",") })}>
                    <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Enviar link para redefinir senha" onClick={() => handleResetPassword(t)}>
                    <KeyRound className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Remover professora" onClick={() => handleRemoveTeacher(t)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={teacherDialog} onOpenChange={setTeacherDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nova professora</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input
                value={teacherForm.name}
                onChange={(e) => setTeacherForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="Nome da professora"
                className="w-full min-w-0"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input
                type="email"
                value={teacherForm.email}
                onChange={(e) => setTeacherForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="email@exemplo.com"
                className="w-full min-w-0"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Valor da hora/aula (R$)</Label>
              <Input
                inputMode="decimal"
                value={teacherForm.rate}
                onChange={(e) => setTeacherForm((f) => ({ ...f, rate: e.target.value }))}
                placeholder="40,00"
                className="w-full min-w-0"
              />
            </div>
            <Button className="w-full" onClick={handleAddTeacher} disabled={savingTeacher}>
              {savingTeacher ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cadastrar professora"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!staffEdit} onOpenChange={(o) => !o && setStaffEdit(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{staffEdit?.rate != null ? "Editar professora" : "Editar nome"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input
                value={staffEdit?.full_name || ""}
                onChange={(e) => setStaffEdit((d) => ({ ...d, full_name: e.target.value }))}
                placeholder="Nome completo"
                className="w-full min-w-0"
              />
            </div>
            <p className="text-xs text-muted-foreground">{staffEdit?.email}</p>
            {staffEdit?.rate != null && (
              <div className="space-y-1.5">
                <Label>Valor da hora/aula (R$)</Label>
                <Input
                  inputMode="decimal"
                  value={staffEdit.rate}
                  onChange={(e) => setStaffEdit((d) => ({ ...d, rate: e.target.value }))}
                  placeholder="40,00"
                  className="w-full min-w-0"
                />
              </div>
            )}
            <Button className="w-full" onClick={handleSaveStaff} disabled={savingStaff}>
              {savingStaff ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog cadastro manual */}
      {manualDialog && (
        <Dialog open={manualDialog} onOpenChange={() => { setManualDialog(false); setManualForm(EMPTY_MANUAL); }}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-heading">Cadastrar Aluna</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div>
                <Label className="text-xs mb-1 block">Nome completo *</Label>
                <Input value={manualForm.name} onChange={(e) => setManualForm((f) => ({ ...f, name: e.target.value }))} className="h-8 text-sm" placeholder="Nome da aluna" />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Email *</Label>
                <Input type="email" value={manualForm.email} onChange={(e) => setManualForm((f) => ({ ...f, email: e.target.value }))} className="h-8 text-sm" placeholder="email@exemplo.com" />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Telefone / WhatsApp</Label>
                <Input value={manualForm.phone} onChange={(e) => setManualForm((f) => ({ ...f, phone: e.target.value }))} className="h-8 text-sm" placeholder="(99) 99999-9999" />
              </div>
              <div className="min-w-0">
                <Label className="text-xs mb-1 block">Data de nascimento</Label>
                <Input type="date" value={manualForm.birth_date} onChange={(e) => setManualForm((f) => ({ ...f, birth_date: e.target.value }))} className="mobile-native-field h-8 text-sm w-full block" />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Plano inicial</Label>
                <Select value={manualForm.plan} onValueChange={(v) => {
                  const selectedPlan = plans.find((p) => p.key === v);
                  setManualForm((f) => ({ ...f, plan: v, credits: selectedPlan?.credits || 4, total_received: "" }));
                }}>
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.key} value={p.key}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {getInstallments(plans.find((p) => p.key === manualForm.plan)) > 1 && (
                <div>
                  <Label className="text-xs mb-1 block">Total recebido pelo plano (R$) *</Label>
                  <Input type="number" min="0" step="0.01" value={manualForm.total_received} onChange={(e) => setManualForm((f) => ({ ...f, total_received: e.target.value }))} className="h-8 text-sm" placeholder="Valor total com juros, se houver" />
                </div>
              )}
              <div className="min-w-0">
                <Label className="text-xs mb-1 block">Início do plano atual</Label>
                <Input type="date" value={manualForm.plan_start_date || format(new Date(), "yyyy-MM-dd")} onChange={(e) => setManualForm((f) => ({ ...f, plan_start_date: e.target.value }))} className="mobile-native-field h-8 text-sm w-full block" />
                <p className="text-[11px] text-muted-foreground mt-1">Válido até {safeFormat(planEndDate(manualForm.plan_start_date || format(new Date(), "yyyy-MM-dd"), plans.find((p) => p.key === manualForm.plan)), "dd/MM/yyyy")}</p>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Créditos iniciais</Label>
                <div className="flex items-center gap-3">
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setManualForm((f) => ({ ...f, credits: Math.max(0, f.credits - 1) }))}>
                    <Minus className="h-3 w-3" />
                  </Button>
                  <span className="text-lg font-bold w-8 text-center">{manualForm.credits}</span>
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setManualForm((f) => ({ ...f, credits: f.credits + 1 }))}>
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </div>
              <Button onClick={handleSaveManual} disabled={savingManual} className="w-full rounded-full">
                {savingManual ? <Loader2 className="h-4 w-4 animate-spin" /> : "Cadastrar aluna"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialog créditos */}
      {creditDialog && (
        <Dialog open={!!creditDialog} onOpenChange={() => { setCreditDialog(null); setCreditValue(0); }}>
          <DialogContent className="max-w-xs">
            <DialogHeader>
              <DialogTitle className="font-heading">Editar Créditos</DialogTitle>
            </DialogHeader>
            <div className="py-2">
              <p className="text-sm text-muted-foreground mb-4">
                {creditDialog.student.full_name || creditDialog.student.email}<br />
                <span className="font-semibold text-foreground">Atual: {creditDialog.student.credits || 0} créditos</span>
              </p>
              <Label className="text-xs mb-2 block">Ajuste (positivo = adicionar, negativo = remover)</Label>
              <div className="flex items-center gap-3 justify-center my-4">
                <Button variant="outline" size="icon" onClick={() => setCreditValue((v) => v - 1)}>
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="text-3xl font-bold font-heading w-12 text-center">
                  {creditValue > 0 ? `+${creditValue}` : creditValue}
                </span>
                <Button variant="outline" size="icon" onClick={() => setCreditValue((v) => v + 1)}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-center text-sm text-muted-foreground mb-4">
                Total estimado: <strong>{Math.max(0, (creditDialog.student.credits || 0) + creditValue)}</strong> créditos
              </p>
              <Button onClick={handleSaveCredits} disabled={savingCredit || creditValue === 0} className="w-full rounded-full">
                {savingCredit ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialog histórico de pagamentos */}
      {renewTarget && (
        <RenewPlanDialog student={renewTarget} plans={plans} onClose={() => setRenewTarget(null)} />
      )}
      {paymentDialog && (
        <PaymentHistoryDialog student={paymentDialog} onClose={() => setPaymentDialog(null)} />
      )}

      {/* Dialog pausar plano */}
      <Dialog open={!!pauseTarget} onOpenChange={(o) => { if (!o) setPauseTarget(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Pausar plano</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {pauseTarget?.full_name || pauseTarget?.email}
            </p>
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {!pauseStart ? "Toque no dia em que a pausa começa." : !pauseUntil ? "Agora toque no dia do retorno (ou deixe sem retorno)." : "Período selecionado. Toque em outro dia para recomeçar."}
              </p>
              <div className="flex justify-center rounded-lg border">
                <Calendar
                  mode="range"
                  locale={ptBR}
                  defaultMonth={pauseStart ? new Date(pauseStart + "T12:00:00") : new Date()}
                  selected={{ from: pauseStart ? new Date(pauseStart + "T12:00:00") : undefined, to: pauseUntil ? new Date(pauseUntil + "T12:00:00") : undefined }}
                  onDayClick={(day) => {
                    const iso = format(day, "yyyy-MM-dd");
                    if (!pauseStart || pauseUntil || iso <= pauseStart) { setPauseStart(iso); setPauseUntil(""); }
                    else setPauseUntil(iso);
                  }}
                  className="p-3 pointer-events-auto"
                  classNames={{
                    root: "relative", months: "relative", month: "space-y-3",
                    month_caption: "flex justify-center items-center h-8 text-sm font-semibold capitalize",
                    nav: "absolute top-0 inset-x-0 flex justify-between z-10",
                    button_previous: "h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-muted",
                    button_next: "h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-muted",
                    chevron: "h-4 w-4 fill-current",
                    month_grid: "border-collapse", weekdays: "flex", weekday: "w-9 text-[0.75rem] font-normal text-muted-foreground",
                    week: "flex mt-1", day: "h-9 w-9 p-0 text-center text-sm",
                    day_button: "h-9 w-9 rounded-md hover:bg-muted",
                    selected: "bg-primary/20", range_start: "!bg-primary text-primary-foreground rounded-l-md",
                    range_end: "!bg-primary text-primary-foreground rounded-r-md", range_middle: "bg-primary/20 rounded-none",
                    today: "font-bold text-primary", outside: "text-muted-foreground opacity-50", disabled: "opacity-40", hidden: "invisible",
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-muted-foreground">Início da pausa</p>
                  <p className="font-semibold">{pauseStart ? format(new Date(pauseStart + "T12:00:00"), "dd/MM/yyyy") : "—"}</p>
                </div>
                <div className="rounded-md bg-muted/50 p-2">
                  <p className="text-muted-foreground">Retorno</p>
                  <p className="font-semibold">{pauseUntil ? format(new Date(pauseUntil + "T12:00:00"), "dd/MM/yyyy") : "Sem data"}</p>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Sem retorno marcado, a pausa fica sem data definida. Os dias parados são somados na validade automaticamente.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPauseTarget(null)}>Cancelar</Button>
              <Button
                disabled={pausingId === pauseTarget?.id}
                onClick={async () => {
                  const student = pauseTarget;
                  const startISO = /^\d{4}-\d{2}-\d{2}$/.test(pauseStart) ? pauseStart : pauseToday();
                  setPauseTarget(null);
                  await doPause(student, startISO, pauseUntil);
                }}
              >
                {pausingId === pauseTarget?.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Pausar plano"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>



      {/* Dialog editar detalhes */}
      {editDialog && (
        <Dialog open={!!editDialog} onOpenChange={() => setEditDialog(null)}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle className="font-heading">Detalhes da Aluna</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div>
                <Label className="text-xs mb-1 block">Nome completo</Label>
                <Input value={editDialog.full_name} onChange={(e) => setEditDialog((d) => ({ ...d, full_name: e.target.value }))} className="h-8 text-sm" placeholder="Nome da aluna" />
              </div>
              <div>
                <Label className="text-xs mb-1 block">Plano</Label>
                <Select 
                  value={editDialog.student.plan || "4_aulas"} 
                  onValueChange={(v) => {
                    const selectedPlan = plans.find((p) => p.key === v);
                    setEditDialog((d) => {
                      const start = d.plan_start_date || new Date().toISOString().slice(0, 10);
                      return {
                        ...d,
                        plan_start_date: start,
                        plan_end_date: planEndDate(start, selectedPlan),
                        student: { ...d.student, plan: v, credits: selectedPlan?.credits || 4 },
                      };
                    });
                  }}
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((p) => (
                      <SelectItem key={p.key} value={p.key}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Telefone / WhatsApp</Label>
                <Input value={editDialog.phone} onChange={(e) => setEditDialog((d) => ({ ...d, phone: e.target.value }))} className="h-8 text-sm" placeholder="(11) 99999-9999" />
              </div>
              <div className="min-w-0">
                <Label className="text-xs mb-1 block">Data de nascimento</Label>
                <Input type="date" value={editDialog.birth_date} onChange={(e) => setEditDialog((d) => ({ ...d, birth_date: e.target.value }))} className="mobile-native-field h-8 text-sm w-full block" />
              </div>
              <div className="min-w-0">
                <Label className="text-xs mb-1 block">Início do plano atual</Label>
                <Input type="date" value={editDialog.plan_start_date} onChange={(e) => setEditDialog((d) => {
                  const start = e.target.value;
                  const p = plans.find((pl) => pl.key === d.student.plan);
                  return { ...d, plan_start_date: start, plan_end_date: start ? planEndDate(start, p) : d.plan_end_date };
                })} className="mobile-native-field h-8 text-sm w-full block" />
                <p className="text-[11px] text-muted-foreground mt-1">A validade é calculada automaticamente pela duração do plano.</p>
              </div>
              <div className="min-w-0">
                <Label className="text-xs mb-1 block">Válido até</Label>
                <Input type="date" value={editDialog.plan_end_date} onChange={(e) => setEditDialog((d) => ({ ...d, plan_end_date: e.target.value }))} className="mobile-native-field h-8 text-sm w-full block" />
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <Input type="number" min="0" placeholder="Dias" value={editDialog.daysToAdd} onChange={(e) => setEditDialog((d) => ({ ...d, daysToAdd: e.target.value }))} className="mobile-native-field h-8 text-sm w-24" />
                  <Button type="button" size="sm" variant="outline" className="h-8 text-xs rounded-full"
                    onClick={() => setEditDialog((d) => ({ ...d, plan_end_date: addDaysISO(d.plan_end_date || d.plan_start_date || new Date().toISOString().slice(0, 10), Number(d.daysToAdd) || 0) }))}
                    disabled={!Number(editDialog.daysToAdd)}>
                    +Adicionar
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-8 text-xs rounded-full"
                    onClick={() => setEditDialog((d) => {
                      const p = plans.find((pl) => pl.key === d.student.plan);
                      return { ...d, plan_end_date: planEndDate(d.plan_start_date || format(new Date(), "yyyy-MM-dd"), p) };
                    })}>
                    Recalcular pelo plano ({durationLabel(getDurationDays(plans.find((pl) => pl.key === editDialog.student.plan)))})
                  </Button>
                </div>
              </div>
              <div>
                <Label className="text-xs mb-1 block">Observações</Label>
                <Input value={editDialog.notes} onChange={(e) => setEditDialog((d) => ({ ...d, notes: e.target.value }))} className="h-8 text-sm" placeholder="Ex: lesão no joelho..." />
              </div>
              <Button onClick={handleSaveEdit} disabled={savingEdit} className="w-full rounded-full">
                {savingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      <CreditHistoryDialog student={creditHistory} onClose={() => setCreditHistory(null)} />
      <VacationExtensionDialog open={vacationOpen} onClose={() => setVacationOpen(false)} students={students} />
    </div>
  );
}