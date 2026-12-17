import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { getCredits } from "@/utils";
import { appliedExtensions, closureDays, editExtensionPatch, extensionKey, vacationCandidates } from "@/lib/vacationExtension";

const br = (iso) => (iso ? iso.split("-").reverse().join("/") : "—");

export default function VacationExtensionDialog({ open, onClose, students }) {
  const queryClient = useQueryClient();
  const [start, setStart] = useState("2026-12-23");
  const [end, setEnd] = useState("2027-01-10");
  const [skip, setSkip] = useState({});
  const [saving, setSaving] = useState(false);
  const [editEnds, setEditEnds] = useState({});
  const applied = useMemo(() => appliedExtensions(students), [students]);

  const editGroup = async (g, newEnd) => {
    const msg = newEnd
      ? `Mudar o fim das férias para ${br(newEnd)}? ${closureDays(g.start, newEnd) - g.days >= 0 ? "Soma" : "Desconta"} ${Math.abs(closureDays(g.start, newEnd) - g.days)} dia(s) na validade de ${g.users.length} aluna(s).`
      : `Desfazer a extensão de ${g.days} dias de ${g.users.length} aluna(s)? A validade volta para a data anterior.`;
    if (!window.confirm(msg)) return;
    setSaving(true);
    let ok = 0;
    for (const u of g.users) {
      const fields = editExtensionPatch(u, g.key, newEnd);
      try {
        await base44.entities.User.update(u.id, { ...fields, data: { ...fields } });
        ok += 1;
      } catch { /* continua */ }
    }
    setSaving(false);
    queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    queryClient.invalidateQueries({ queryKey: ["myProfile"] });
    if (ok === g.users.length) toast.success(newEnd ? `Férias atualizadas para ${ok} aluna(s).` : `Extensão desfeita para ${ok} aluna(s).`);
    else toast.error(`Atualizado para ${ok} de ${g.users.length}. Tente de novo.`);
    setEditEnds((e) => ({ ...e, [g.key]: undefined }));
  };

  const days = closureDays(start, end);
  const list = useMemo(() => vacationCandidates(students, start, end, getCredits), [students, start, end]);
  const chosen = list.filter((c) => !c.applied && !skip[c.user.id]);

  const confirm = async () => {
    if (!chosen.length) return;
    if (!window.confirm(`Somar ${days} dias na validade de ${chosen.length} aluna(s)?`)) return;
    setSaving(true);
    const key = extensionKey(start, end);
    let ok = 0;
    for (const c of chosen) {
      const prev = (c.user.data?.vacation_extensions ?? c.user.vacation_extensions) || [];
      const fields = { plan_end_date: c.newEnd, vacation_extensions: [...prev, key] };
      try {
        await base44.entities.User.update(c.user.id, { ...fields, data: { ...fields } });
        ok += 1;
      } catch { /* continua com as próximas */ }
    }
    setSaving(false);
    queryClient.invalidateQueries({ queryKey: ["allUsers"] });
    queryClient.invalidateQueries({ queryKey: ["myProfile"] });
    if (ok === chosen.length) toast.success(`Validade estendida para ${ok} aluna(s).`);
    else toast.error(`Estendida para ${ok} de ${chosen.length}. Tente de novo para as demais.`);
    if (ok) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Estender planos por férias</DialogTitle></DialogHeader>
        {applied.length > 0 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold">Férias já aplicadas</p>
            {applied.map((g) => {
              const newEnd = editEnds[g.key] ?? g.end;
              const changed = newEnd !== g.end && closureDays(g.start, newEnd) > 0;
              return (
                <div key={g.key} className="p-3 rounded-lg border border-border space-y-2 text-sm">
                  <p className="font-medium">{br(g.start)} a {br(g.end)} · {g.days} dias · {g.users.length} aluna(s)</p>
                  <p className="text-muted-foreground">{g.users.map((u) => u.full_name || u.email).join(", ")}</p>
                  <div>
                    <Label htmlFor={`vac-edit-${g.key}`}>Novo fim das férias</Label>
                    <Input id={`vac-edit-${g.key}`} type="date" value={newEnd} min={g.start} onChange={(e) => setEditEnds((x) => ({ ...x, [g.key]: e.target.value }))} className="mobile-native-field h-9" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" disabled={saving || !changed} onClick={() => editGroup(g, newEnd)}>Salvar nova data</Button>
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => editGroup(g, null)}>Desfazer extensão</Button>
                  </div>
                </div>
              );
            })}
            <hr className="border-border" />
            <p className="text-sm font-semibold">Aplicar novas férias</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Aparecem só alunas ativas, com plano válido, pelo menos 1 crédito e sem pausa no primeiro dia das férias. Uma pausa agendada para depois não impede a extensão. Os créditos não mudam.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="vac-start">Início</Label><Input id="vac-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} className="mobile-native-field h-9" /></div>
          <div><Label htmlFor="vac-end">Fim</Label><Input id="vac-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} className="mobile-native-field h-9" /></div>
        </div>
        <p className="text-sm font-medium">{days ? `${days} dias de férias` : "Escolha datas válidas"}</p>
        <div className="space-y-2">
          {list.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Nenhuma aluna com créditos nesse período.</p>
          ) : list.map((c) => (
            <label key={c.user.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 items-start p-3 rounded-lg border border-border">
              <Checkbox
                checked={!c.applied && !skip[c.user.id]}
                disabled={c.applied}
                onCheckedChange={(v) => setSkip((s) => ({ ...s, [c.user.id]: !v }))}
              />
              <div className="min-w-0 text-sm">
                <p className="font-medium truncate">{c.user.full_name || c.user.email}</p>
                <p className="text-muted-foreground">
                  {c.credits} crédito{c.credits !== 1 ? "s" : ""} · vence {br(c.currentEnd)} → {br(c.newEnd)}
                </p>
                {c.applied && <p className="text-xs text-primary">Já estendida nessas férias</p>}
              </div>
            </label>
          ))}
        </div>
        <Button onClick={confirm} disabled={saving || !chosen.length} className="w-full">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : `Confirmar extensão (${chosen.length})`}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
