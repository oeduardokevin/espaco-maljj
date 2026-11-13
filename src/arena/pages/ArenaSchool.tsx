import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  CalendarCheck, Check, ChevronLeft, ChevronRight, GraduationCap, Loader2, MessageCircle, Plus, Search, UserPlus, Users, UserRound, Wallet, X,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/kit";
import { EmptyState } from "@/components/EmptyState";
import { MoneyInput } from "@/components/form/MoneyInput";
import { brl, formatPhone, waLink } from "@/lib/format";
import { maskPhone, moneyInput, onlyDigits, parseMoney } from "@/lib/masks";
import { cn } from "@/lib/utils";
import { WEEKDAYS, WEEKDAYS_SHORT, fromMin, hLabel, toMin, useArenaCourts } from "../data";
import { METHOD_LABEL, addDays, dowOf, hhmm, isoDay, type PayMethod } from "../agendaData";
import {
  SPORTS, addMonths, monthLabel, monthStart, sportColor, useAttendance, useClasses, useEnroll, useEnrollments, useFees, useSaveAttendance,
  useSaveClass, useSaveStudent, useSaveTeacher, useStudents, useTeachers, useUpdateEnrollment, useUpdateFee,
  type ArenaClass, type Enrollment, type Fee, type Student, type Teacher,
} from "../escolinhaData";

type Tab = "turmas" | "alunos" | "mensalidades" | "frequencia" | "professores";
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const timeOf = (c: Pick<ArenaClass, "weekday" | "start_time" | "end_time">) => `${WEEKDAYS_SHORT[c.weekday]} · ${hLabel(hhmm(c.start_time))}–${hLabel(hhmm(c.end_time))}`;
const initial = (s: string) => s.trim().slice(0, 1).toUpperCase();
const contactOf = (s?: { phone: string | null; guardian_phone: string | null } | null) => s?.guardian_phone || s?.phone || null;

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cn("block", className)}><span className="mb-1.5 block text-[13.5px] font-semibold">{label}</span>{children}</label>;
}

/* ── Turma: formulário ──────────────────────────────────────────────────── */
function ClassForm({ cls, open, onOpenChange }: { cls: ArenaClass | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: teachers = [] } = useTeachers();
  const { data: courts } = useArenaCourts();
  const save = useSaveClass();
  const [f, setF] = useState({ name: "", sport: "Vôlei", teacher_id: "", weekday: 1, start: "18:00", minutes: 60, capacity: "10", price: "" });
  useEffect(() => {
    if (!open) return;
    setF(cls
      ? { name: cls.name, sport: cls.sport, teacher_id: cls.teacher_id ?? "", weekday: cls.weekday, start: hhmm(cls.start_time), minutes: toMin(hhmm(cls.end_time)) - toMin(hhmm(cls.start_time)), capacity: String(cls.capacity), price: moneyInput(cls.monthly_price) }
      : { name: "", sport: "Vôlei", teacher_id: teachers[0]?.id ?? "", weekday: 1, start: "18:00", minutes: 60, capacity: "10", price: moneyInput(140) });
  }, [open, cls]); // eslint-disable-line react-hooks/exhaustive-deps
  const autoName = `${f.sport} ${WEEKDAYS[f.weekday]} ${hLabel(f.start)}`;
  async function submit() {
    const price = parseMoney(f.price);
    const cap = Number(f.capacity);
    if (!courts?.[0]) return toast.error("Cadastre a quadra em Configurações.");
    if (price == null) return toast.error("Informe a mensalidade.");
    if (!cap || cap < 1) return toast.error("Informe quantas vagas a turma tem.");
    try {
      await save.mutateAsync({
        id: cls?.id, name: f.name.trim() || autoName, sport: f.sport, teacher_id: f.teacher_id || null, court_id: cls?.court_id ?? courts[0].id,
        weekday: f.weekday, start_time: f.start, end_time: fromMin(toMin(f.start) + f.minutes), capacity: cap, monthly_price: price,
      });
      toast.success(cls ? "Turma atualizada." : "Turma criada. Ela já aparece na agenda.");
      onOpenChange(false);
    } catch { toast.error("Não foi possível salvar a turma."); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>{cls ? "Editar turma" : "Nova turma"}</DialogTitle>
        <DialogDescription className="-mt-3">A turma ocupa a quadra toda semana no horário escolhido.</DialogDescription>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((s) => (
              <button key={s} type="button" onClick={() => setF({ ...f, sport: s })} aria-pressed={f.sport === s}
                className={cn("h-9 rounded-full px-3.5 text-[13.5px] font-semibold ring-1 ring-inset", f.sport === s ? "bg-gold text-ink ring-gold" : "ring-border")}>{s}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Dia">
              <select className="field" value={f.weekday} onChange={(e) => setF({ ...f, weekday: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}
              </select>
            </Field>
            <Field label="Horário">
              <select className="field tabular" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })}>
                {Array.from({ length: 36 }, (_, i) => fromMin(360 + i * 30)).map((t) => <option key={t} value={t}>{hLabel(t)}</option>)}
              </select>
            </Field>
            <Field label="Duração">
              <select className="field" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })}>
                {[60, 90, 120].map((m) => <option key={m} value={m}>{m === 90 ? "1h30" : `${m / 60}h`}</option>)}
              </select>
            </Field>
            <Field label="Vagas">
              <input className="field tabular" inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: onlyDigits(e.target.value).slice(0, 3) })} />
            </Field>
          </div>
          <Field label="Professor">
            <select className="field" value={f.teacher_id} onChange={(e) => setF({ ...f, teacher_id: e.target.value })}>
              <option value="">Sem professor</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Mensalidade"><MoneyInput value={f.price} onChange={(v) => setF({ ...f, price: v })} /></Field>
          <Field label="Nome da turma"><input className="field" placeholder={autoName} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="flex gap-2">
            {cls && <Button variant="outline" className="text-destructive" disabled={save.isPending} onClick={async () => { await save.mutateAsync({ id: cls.id, name: cls.name, active: false }); toast.success("Turma encerrada."); onOpenChange(false); }}>Encerrar turma</Button>}
            <Button size="lg" className="flex-1" onClick={submit} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Salvar</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── Aluno: formulário ──────────────────────────────────────────────────── */
function StudentForm({ student, open, onOpenChange, onSaved }: { student: Student | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved?: (s: Student) => void }) {
  const save = useSaveStudent();
  const [f, setF] = useState({ name: "", phone: "", birthdate: "", guardian_name: "", guardian_phone: "", notes: "" });
  useEffect(() => {
    if (open) setF({
      name: student?.name ?? "", phone: student?.phone ? maskPhone(student.phone) : "", birthdate: student?.birthdate ?? "",
      guardian_name: student?.guardian_name ?? "", guardian_phone: student?.guardian_phone ? maskPhone(student.guardian_phone) : "", notes: student?.notes ?? "",
    });
  }, [open, student]);
  async function submit() {
    if (f.name.trim().length < 2) return toast.error("Informe o nome do aluno.");
    const phone = onlyDigits(f.phone), gphone = onlyDigits(f.guardian_phone);
    if ((phone && phone.length < 10) || (gphone && gphone.length < 10)) return toast.error("Celular incompleto.");
    try {
      const s = await save.mutateAsync({ id: student?.id, name: f.name, phone: phone || null, birthdate: f.birthdate || null, guardian_name: f.guardian_name.trim() || null, guardian_phone: gphone || null, notes: f.notes.trim() || null });
      toast.success(student ? "Aluno atualizado." : "Aluno cadastrado.");
      onSaved?.(s); onOpenChange(false);
    } catch { toast.error("Não foi possível salvar o aluno."); }
  }
  const age = f.birthdate ? Math.floor((Date.now() - new Date(f.birthdate + "T12:00:00").getTime()) / 31557600000) : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{student ? "Editar aluno" : "Novo aluno"}</DialogTitle>
        <DialogDescription className="-mt-3">Para menores, preencha o responsável: é ele quem recebe a cobrança.</DialogDescription>
        <div className="space-y-4">
          <Field label="Nome do aluno"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Celular"><input className="field tabular" inputMode="tel" placeholder="(31) 99999-9999" value={f.phone} onChange={(e) => setF({ ...f, phone: maskPhone(e.target.value) })} /></Field>
            <Field label={age != null && age >= 0 ? `Nascimento (${age} anos)` : "Nascimento"}><input type="date" className="field" value={f.birthdate} onChange={(e) => setF({ ...f, birthdate: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Responsável"><input className="field" value={f.guardian_name} onChange={(e) => setF({ ...f, guardian_name: e.target.value })} placeholder="Opcional" /></Field>
            <Field label="Celular do responsável"><input className="field tabular" inputMode="tel" placeholder="(31) 99999-9999" value={f.guardian_phone} onChange={(e) => setF({ ...f, guardian_phone: maskPhone(e.target.value) })} /></Field>
          </div>
          <Field label="Observação"><input className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Opcional" /></Field>
          <Button size="lg" className="w-full" onClick={submit} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Salvar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ── Turma: ficha com alunos, matrícula e lista de espera ────────────────── */
function ClassSheet({ cls, onClose, onEdit }: { cls: ArenaClass | null; onClose: () => void; onEdit: () => void }) {
  const { data: enrollments = [] } = useEnrollments();
  const { data: students = [] } = useStudents();
  const enroll = useEnroll();
  const updateEnr = useUpdateEnrollment();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [newStudent, setNewStudent] = useState(false);
  useEffect(() => { setAdding(false); setQ(""); }, [cls?.id]);
  if (!cls) return null;
  const list = enrollments.filter((e) => e.class_id === cls.id);
  const active = list.filter((e) => e.status === "ativa");
  const waiting = list.filter((e) => e.status === "espera");
  const full = active.length >= cls.capacity;
  const taken = new Set(list.map((e) => e.student_id));
  const options = students.filter((s) => !taken.has(s.id) && (!q.trim() || norm(s.name).includes(norm(q)))).slice(0, 8);

  const add = async (s: Student) => {
    try {
      await enroll.mutateAsync({ student_id: s.id, class_id: cls.id, status: full ? "espera" : "ativa", monthly_price: cls.monthly_price, due_day: 10 });
      toast.success(full ? `${s.name} entrou na lista de espera.` : `${s.name} matriculado.`);
      setQ("");
    } catch { toast.error("Não foi possível matricular."); }
  };

  return (
    <>
      <Dialog open={!!cls} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="gap-0 p-0 sm:max-w-xl sm:p-0">
          <div className="hero-espresso px-6 pb-5 pt-6 sm:rounded-t-2xl">
            <div className="pr-10">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 py-1 text-[12px] font-bold text-espresso-fg">
                <span className="h-2 w-2 rounded-full" style={{ background: sportColor(cls.sport) }} /> {cls.sport}
              </span>
              <DialogTitle className="mt-2 text-[22px] font-bold leading-tight text-espresso-fg">{cls.name}</DialogTitle>
              <DialogDescription className="mt-1 text-[14px] text-espresso-muted">
                {WEEKDAYS[cls.weekday]}, {hLabel(hhmm(cls.start_time))} às {hLabel(hhmm(cls.end_time))}{cls.teacher ? ` · ${cls.teacher.name}` : ""} · {brl(cls.monthly_price)}/mês
              </DialogDescription>
              <div className="mt-4 flex items-center gap-3">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, (active.length / cls.capacity) * 100)}%` }} />
                </div>
                <span className="text-[13px] font-semibold tabular text-espresso-fg">{active.length}/{cls.capacity} vagas</span>
                <Button size="sm" variant="outline" className="h-8 border-white/20 bg-transparent text-espresso-fg hover:bg-white/10 hover:text-espresso-fg" onClick={onEdit}>Editar</Button>
              </div>
            </div>
          </div>
          <div className="space-y-5 p-6">
            {adding ? (
              <div className="space-y-2 rounded-2xl bg-gold/[0.07] p-3 ring-1 ring-inset ring-gold/30">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <input className="field pl-10" placeholder="Buscar aluno" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
                  </div>
                  <button type="button" onClick={() => setAdding(false)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-tint/[0.06]" aria-label="Fechar"><X className="h-4 w-4" /></button>
                </div>
                {full && <p className="px-1 text-[13px] font-semibold text-warning">Turma cheia: quem você escolher entra na lista de espera.</p>}
                <div className="max-h-52 overflow-y-auto">
                  {options.map((s) => (
                    <button key={s.id} type="button" disabled={enroll.isPending} onClick={() => add(s)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-tint/[0.05]">
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-tint/[0.06] text-[13px] font-bold">{initial(s.name)}</span>
                      <span className="flex-1 truncate font-medium">{s.name}</span>
                      <Plus className="h-4 w-4 text-gold-soft" />
                    </button>
                  ))}
                  <button type="button" onClick={() => setNewStudent(true)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left font-semibold text-gold-soft hover:bg-gold/[0.08]">
                    <UserPlus className="h-4 w-4" /> Cadastrar aluno novo
                  </button>
                </div>
              </div>
            ) : (
              <Button className="w-full" onClick={() => setAdding(true)}><UserPlus /> {full ? "Adicionar à lista de espera" : "Matricular aluno"}</Button>
            )}

            {[{ t: `Matriculados (${active.length})`, rows: active }, { t: `Lista de espera (${waiting.length})`, rows: waiting }].map((g) => (g.rows.length > 0 || g.t.startsWith("Matriculados")) && (
              <div key={g.t}>
                <p className="mb-2 text-[13px] font-bold uppercase tracking-wider text-muted-foreground">{g.t}</p>
                {g.rows.length === 0 ? <p className="rounded-2xl bg-tint/[0.03] p-4 text-center text-[14px] text-muted-foreground">Nenhum aluno ainda.</p> : (
                  <ul className="divide-y divide-border rounded-2xl ring-1 ring-inset ring-border">
                    {g.rows.map((e) => {
                      const wa = waLink(contactOf(e.student), `Olá! Aqui é da Arena Maljj, sobre a turma ${cls.name}.`);
                      return (
                        <li key={e.id} className="flex items-center gap-3 px-3.5 py-2.5">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold/15 text-[13px] font-bold text-gold-soft">{initial(e.student?.name ?? "?")}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{e.student?.name}</span>
                            <span className="block truncate text-[12.5px] text-muted-foreground">{brl(e.monthly_price)}/mês · vence dia {e.due_day}</span>
                          </span>
                          {wa && <a href={wa} target="_blank" rel="noreferrer" className="grid h-9 w-9 place-items-center rounded-full text-success hover:bg-success/10" aria-label="WhatsApp"><MessageCircle className="h-4 w-4" /></a>}
                          {e.status === "espera" && !full && (
                            <Button size="sm" variant="outline" className="h-8" onClick={() => updateEnr.mutateAsync({ id: e.id, status: "ativa" }).then(() => toast.success("Matrícula confirmada."))}>Matricular</Button>
                          )}
                          <button type="button" className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Tirar da turma"
                            onClick={() => updateEnr.mutateAsync({ id: e.id, status: "cancelada" }).then(() => toast.success("Aluno saiu da turma."))}>
                            <X className="h-4 w-4" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <StudentForm student={null} open={newStudent} onOpenChange={setNewStudent} onSaved={(s) => void add(s)} />
    </>
  );
}

/* ── Abas ──────────────────────────────────────────────────────────────── */
function ClassesTab({ onOpen, onNew }: { onOpen: (c: ArenaClass) => void; onNew: () => void }) {
  const { data: classes = [], isLoading } = useClasses();
  const { data: enrollments = [] } = useEnrollments();
  if (isLoading) return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="skeleton h-40" />)}</div>;
  if (!classes.length) return <EmptyState icon={GraduationCap} title="Nenhuma turma" text="Crie a primeira turma: ela já ocupa o horário na agenda." action={<Button onClick={onNew}><Plus /> Nova turma</Button>} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => {
        const act = enrollments.filter((e) => e.class_id === c.id && e.status === "ativa").length;
        const wait = enrollments.filter((e) => e.class_id === c.id && e.status === "espera").length;
        const pct = Math.min(100, (act / c.capacity) * 100);
        return (
          <button key={c.id} type="button" onClick={() => onOpen(c)} className="card card-hover relative overflow-hidden p-5 text-left">
            <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: sportColor(c.sport) }} />
            <div className="flex items-start justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wider text-muted-foreground">{c.sport}</span>
              <span className="rounded-full bg-tint/[0.05] px-2.5 py-0.5 text-[12.5px] font-semibold tabular">{timeOf(c)}</span>
            </div>
            <p className="mt-2 font-display text-[19px] leading-tight">{c.name}</p>
            <p className="mt-1 text-[13.5px] text-muted-foreground">{c.teacher?.name ?? "Sem professor"} · {brl(c.monthly_price)}/mês</p>
            <div className="mt-4 flex items-center gap-2.5">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-tint/[0.07]"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: sportColor(c.sport) }} /></div>
              <span className="text-[13px] font-semibold tabular">{act}/{c.capacity}</span>
            </div>
            {wait > 0 && <p className="mt-2 text-[12.5px] font-semibold text-warning">{wait} na lista de espera</p>}
          </button>
        );
      })}
    </div>
  );
}

function StudentsTab({ onEdit }: { onEdit: (s: Student) => void }) {
  const { data: students = [], isLoading } = useStudents();
  const { data: enrollments = [] } = useEnrollments();
  const [q, setQ] = useState("");
  const list = students.filter((s) => !q.trim() || norm(s.name).includes(norm(q)) || norm(s.guardian_name ?? "").includes(norm(q)));
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input className="field pl-10" placeholder="Buscar aluno ou responsável" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar aluno" />
      </div>
      {isLoading ? <div className="skeleton h-40" /> : list.length === 0 ? (
        <EmptyState icon={Users} title={students.length ? "Ninguém com esse nome" : "Nenhum aluno ainda"} text={students.length ? "Tente outro nome." : "Cadastre alunos aqui ou direto na turma, ao matricular."} />
      ) : (
        <ul className="card divide-y divide-border overflow-hidden p-0">
          {list.map((s) => {
            const mine = enrollments.filter((e) => e.student_id === s.id);
            const wa = waLink(s.guardian_phone || s.phone, `Olá! Aqui é da Arena Maljj.`);
            return (
              <li key={s.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <button type="button" onClick={() => onEdit(s)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold/15 font-bold text-gold-soft">{initial(s.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{s.name}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">
                      {mine.length ? mine.map((e) => `${e.class?.name ?? "Turma"}${e.status === "espera" ? " (espera)" : ""}`).join(" · ") : "Sem turma"}
                      {s.guardian_name ? ` · resp. ${s.guardian_name}` : ""}
                    </span>
                  </span>
                </button>
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="grid h-9 w-9 place-items-center rounded-full text-success hover:bg-success/10" aria-label="WhatsApp"><MessageCircle className="h-4 w-4" /></a>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FeesTab() {
  const [month, setMonth] = useState(monthStart());
  const { data: fees = [], isLoading } = useFees(month);
  const update = useUpdateFee();
  const [filter, setFilter] = useState<"todas" | "aberto" | "atraso">("todas");
  const [paying, setPaying] = useState<Fee | null>(null);
  const [method, setMethod] = useState<PayMethod>("pix");
  const today = isoDay(new Date());
  const late = (f: Fee) => f.status === "pendente" && f.due_date < today;
  const totals = useMemo(() => ({
    expected: fees.filter((f) => f.status !== "isento").reduce((s, f) => s + f.amount, 0),
    received: fees.filter((f) => f.status === "pago").reduce((s, f) => s + f.amount, 0),
    late: fees.filter(late).reduce((s, f) => s + f.amount, 0),
    lateCount: fees.filter(late).length,
  }), [fees]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = fees.filter((f) => filter === "todas" || (filter === "aberto" ? f.status === "pendente" : late(f)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, -1))} aria-label="Mês anterior"><ChevronLeft /></Button>
        <span className="min-w-[150px] text-center font-display text-[20px] first-letter:uppercase">{monthLabel(month)}</span>
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-full" onClick={() => setMonth(addMonths(month, 1))} aria-label="Próximo mês"><ChevronRight /></Button>
      </div>
      <div className="grid grid-cols-3 gap-2.5">
        {[{ l: "Previsto", v: brl(totals.expected) }, { l: "Recebido", v: brl(totals.received), ok: true }, { l: `Atrasado (${totals.lateCount})`, v: brl(totals.late), warn: totals.late > 0 }].map((x) => (
          <div key={x.l} className="card p-3.5 text-center sm:p-4">
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-muted-foreground">{x.l}</p>
            <p className={cn("mt-1 text-[17px] font-bold tabular sm:text-[20px]", x.ok && "text-success", x.warn && "text-destructive")}>{x.v}</p>
          </div>
        ))}
      </div>
      <div className="flex rounded-full bg-tint/[0.05] p-1 sm:w-fit">
        {([["todas", "Todas"], ["aberto", "Em aberto"], ["atraso", "Atrasadas"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className={cn("h-9 flex-1 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold", filter === k ? "bg-surface shadow-card" : "text-muted-foreground")}>{l}</button>
        ))}
      </div>
      {isLoading ? <div className="skeleton h-48" /> : list.length === 0 ? (
        <EmptyState icon={Wallet} title={fees.length ? "Nada com esse filtro" : "Sem mensalidades neste mês"} text={fees.length ? "Tudo em dia por aqui." : "As mensalidades aparecem quando houver alunos matriculados."} />
      ) : (
        <ul className="card divide-y divide-border overflow-hidden p-0">
          {list.map((f) => {
            const isLate = late(f);
            const msg = `Olá! Aqui é da Arena Maljj. A mensalidade de ${monthLabel(f.ref_month)} de ${f.student?.name} (${f.class?.name}) no valor de ${brl(f.amount)} ${isLate ? "está em aberto desde" : "vence em"} ${new Date(f.due_date + "T12:00:00").toLocaleDateString("pt-BR")}. Qualquer dúvida, é só chamar!`;
            const wa = f.status === "pendente" ? waLink(contactOf(f.student), msg) : null;
            return (
              <li key={f.id} className="px-4 py-3.5 sm:flex sm:items-center sm:gap-4 sm:px-5 sm:py-3">
                {/* No celular: nome e valor em cima, turma e situação embaixo, botões numa linha própria */}
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold leading-snug">{f.student?.name}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{f.class?.name} · vence {new Date(f.due_date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                    <span className="text-[15px] font-bold tabular">{brl(f.amount)}</span>
                    <span className={cn("whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold sm:py-1",
                      f.status === "pago" ? "bg-success/15 text-success" : f.status === "isento" ? "bg-muted text-muted-foreground" : isLate ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning")}>
                      {f.status === "pago" ? `Pago${f.payment_method ? ` · ${METHOD_LABEL[f.payment_method]}` : ""}` : f.status === "isento" ? "Isento" : isLate ? "Atrasada" : "Em aberto"}
                    </span>
                  </span>
                </div>
                <div className={cn("flex items-center gap-2 sm:mt-0 sm:shrink-0 sm:gap-1", f.status === "pendente" ? "mt-3" : "mt-1.5 justify-end")}>
                  {wa && (
                    <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold text-success ring-1 ring-inset ring-success/30 hover:bg-success/10 sm:h-9 sm:w-9 sm:justify-center sm:px-0 sm:ring-0" aria-label="Cobrar no WhatsApp" title="Cobrar no WhatsApp">
                      <MessageCircle className="h-4 w-4" /><span className="sm:hidden">Cobrar</span>
                    </a>
                  )}
                  {f.status === "pendente" ? (
                    <Button size="sm" className="h-10 flex-1 sm:h-9 sm:flex-none" onClick={() => { setPaying(f); setMethod("pix"); }}><Check /> Recebi {brl(f.amount)}</Button>
                  ) : (
                    <Button size="sm" variant="ghost" className="h-8 px-2 text-[13px] text-muted-foreground sm:h-9" disabled={update.isPending}
                      onClick={() => update.mutateAsync({ id: f.id, status: "pendente", paid_at: null, payment_method: null }).then(() => toast.success("Desfeito."))}>Desfazer</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>Receber mensalidade</DialogTitle>
          <DialogDescription className="-mt-3">{paying?.student?.name} · {paying ? brl(paying.amount) : ""}</DialogDescription>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => (
              <button key={m} type="button" onClick={() => setMethod(m)} aria-pressed={method === m} className={cn("h-10 flex-1 rounded-full text-[14px] font-semibold ring-1 ring-inset", method === m ? "bg-gold text-ink ring-gold" : "ring-border")}>{METHOD_LABEL[m]}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" disabled={update.isPending} onClick={() => paying && update.mutateAsync({ id: paying.id, status: "isento" }).then(() => { toast.success("Mensalidade isenta."); setPaying(null); })}>Isentar</Button>
            <Button className="flex-1" disabled={update.isPending} onClick={() => paying && update.mutateAsync({ id: paying.id, status: "pago", paid_at: today, payment_method: method }).then(() => { toast.success("Mensalidade recebida."); setPaying(null); })}>
              {update.isPending && <Loader2 className="animate-spin" />} Confirmar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Última data em que a turma aconteceu (hoje, se for o dia dela). */
function lastClassDate(weekday: number) {
  const today = isoDay(new Date());
  const back = (dowOf(today) - weekday + 7) % 7;
  return addDays(today, -back);
}

function AttendanceTab() {
  const { data: classes = [] } = useClasses();
  const { data: enrollments = [] } = useEnrollments();
  const [classId, setClassId] = useState<string | null>(null);
  const cls = classes.find((c) => c.id === classId) ?? classes[0] ?? null;
  const [picked, setDate] = useState<{ cls: string; date: string } | null>(null);
  // A data nasce junto com a turma (sem um render com data vazia, que gerava erro 400).
  const date = cls ? (picked?.cls === cls.id ? picked.date : lastClassDate(cls.weekday)) : "";
  const { data: saved } = useAttendance(cls?.id ?? null, date);
  const save = useSaveAttendance();
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  useEffect(() => setMarks(saved ?? {}), [saved]);
  const roster = enrollments.filter((e) => cls && e.class_id === cls.id && e.status === "ativa");
  const present = roster.filter((e) => marks[e.student_id]).length;

  if (!classes.length) return <EmptyState icon={CalendarCheck} title="Nenhuma turma" text="Crie uma turma para marcar a frequência." />;
  return (
    <div className="space-y-4">
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        {classes.map((c) => (
          <button key={c.id} type="button" onClick={() => setClassId(c.id)} aria-pressed={cls?.id === c.id}
            className={cn("shrink-0 rounded-2xl px-3.5 py-2 text-left ring-1 ring-inset", cls?.id === c.id ? "bg-gold text-ink ring-gold" : "ring-border")}>
            <span className="block text-[13.5px] font-semibold">{c.name}</span>
            <span className={cn("block text-[12px]", cls?.id === c.id ? "text-ink/70" : "text-muted-foreground")}>{timeOf(c)}</span>
          </button>
        ))}
      </div>
      {cls && (
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => cls && setDate({ cls: cls.id, date: addDays(date, -7) })} aria-label="Aula anterior"><ChevronLeft /></Button>
              <span className="min-w-[150px] text-center font-semibold">{date && new Date(date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "short" })}</span>
              <Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => cls && setDate({ cls: cls.id, date: addDays(date, 7) })} aria-label="Próxima aula"><ChevronRight /></Button>
            </div>
            <span className="ml-auto text-[14px] text-muted-foreground">{present} de {roster.length} presentes</span>
          </div>
          {roster.length === 0 ? <p className="py-6 text-center text-muted-foreground">Nenhum aluno matriculado nesta turma.</p> : (
            <ul className="divide-y divide-border">
              {roster.map((e) => {
                const on = !!marks[e.student_id];
                return (
                  <li key={e.id}>
                    <button type="button" onClick={() => setMarks({ ...marks, [e.student_id]: !on })} className="flex w-full items-center gap-3 py-2.5 text-left">
                      <span className={cn("grid h-8 w-8 place-items-center rounded-full ring-1 ring-inset transition-colors", on ? "bg-success text-white ring-success" : "ring-border text-transparent")}><Check className="h-4 w-4" strokeWidth={3} /></span>
                      <span className="flex-1 font-medium">{e.student?.name}</span>
                      <span className={cn("text-[13px] font-semibold", on ? "text-success" : "text-muted-foreground")}>{on ? "Presente" : "Faltou"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {roster.length > 0 && (
            <Button className="mt-4 w-full" disabled={save.isPending} onClick={() => save.mutateAsync({ classId: cls.id, date, marks: Object.fromEntries(roster.map((e) => [e.student_id, !!marks[e.student_id]])) }).then(() => toast.success("Frequência salva."), () => toast.error("Não foi possível salvar."))}>
              {save.isPending && <Loader2 className="animate-spin" />} Salvar frequência
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function TeachersTab() {
  const { data: teachers = [] } = useTeachers();
  const { data: classes = [] } = useClasses();
  const save = useSaveTeacher();
  const [edit, setEdit] = useState<Partial<Teacher> | null>(null);
  return (
    <div className="space-y-3">
      <ul className="card divide-y divide-border overflow-hidden p-0">
        {teachers.map((t) => {
          const mine = classes.filter((c) => c.teacher_id === t.id);
          return (
            <li key={t.id}>
              <button type="button" onClick={() => setEdit({ ...t, phone: t.phone ? maskPhone(t.phone) : "" })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-tint/[0.03] sm:px-5">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-espresso text-gold"><UserRound className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="block truncate text-[13px] text-muted-foreground">{mine.length ? mine.map((c) => c.name).join(" · ") : "Sem turma"}{t.phone ? ` · ${formatPhone(t.phone)}` : ""}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Button variant="outline" onClick={() => setEdit({ name: "", phone: "" })}><Plus /> Novo professor</Button>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogTitle>{edit?.id ? "Editar professor" : "Novo professor"}</DialogTitle>
          <div className="space-y-4">
            <Field label="Nome"><input className="field" value={edit?.name ?? ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></Field>
            <Field label="Celular"><input className="field tabular" inputMode="tel" value={edit?.phone ?? ""} onChange={(e) => setEdit({ ...edit, phone: maskPhone(e.target.value) })} placeholder="(31) 99999-9999" /></Field>
            <Button className="w-full" disabled={save.isPending} onClick={async () => {
              if (!edit?.name?.trim()) return toast.error("Informe o nome.");
              try { await save.mutateAsync({ id: edit.id, name: edit.name, phone: onlyDigits(edit.phone ?? "") || null }); toast.success("Professor salvo."); setEdit(null); }
              catch { toast.error("Não foi possível salvar."); }
            }}>Salvar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function ArenaSchool() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("aba") as Tab) || "turmas";
  const setTab = (t: Tab) => setParams((p) => { const n = new URLSearchParams(p); if (t === "turmas") n.delete("aba"); else n.set("aba", t); n.delete("turma"); return n; }, { replace: true });
  const { data: classes = [] } = useClasses();
  const openId = params.get("turma");
  const opened = classes.find((c) => c.id === openId) ?? null;
  const setOpen = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set("turma", id); else n.delete("turma"); return n; }, { replace: true });
  const [classForm, setClassForm] = useState<{ cls: ArenaClass | null } | null>(null);
  const [studentForm, setStudentForm] = useState<{ s: Student | null } | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="hidden font-display text-[34px] leading-none lg:block">Escolinha</h1>
          <p className="text-[14.5px] text-muted-foreground lg:mt-2">Turmas, alunos, mensalidades e frequência.</p>
        </div>
        {tab === "turmas" && <Button onClick={() => setClassForm({ cls: null })}><Plus /> Nova turma</Button>}
        {tab === "alunos" && <Button onClick={() => setStudentForm({ s: null })}><UserPlus /> Novo aluno</Button>}
      </div>
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
        <Segmented
          value={tab}
          onChange={(v) => setTab(v as Tab)}
          options={[
            { id: "turmas", label: "Turmas" }, { id: "alunos", label: "Alunos" }, { id: "mensalidades", label: "Mensalidades" },
            { id: "frequencia", label: "Frequência" }, { id: "professores", label: "Professores" },
          ]}
        />
      </div>

      {tab === "turmas" && <ClassesTab onOpen={(c) => setOpen(c.id)} onNew={() => setClassForm({ cls: null })} />}
      {tab === "alunos" && <StudentsTab onEdit={(s) => setStudentForm({ s })} />}
      {tab === "mensalidades" && <FeesTab />}
      {tab === "frequencia" && <AttendanceTab />}
      {tab === "professores" && <TeachersTab />}

      <ClassSheet cls={opened} onClose={() => setOpen(null)} onEdit={() => opened && setClassForm({ cls: opened })} />
      <ClassForm cls={classForm?.cls ?? null} open={!!classForm} onOpenChange={(o) => !o && setClassForm(null)} />
      <StudentForm student={studentForm?.s ?? null} open={!!studentForm} onOpenChange={(o) => !o && setStudentForm(null)} />
    </div>
  );
}

export type { Enrollment };
