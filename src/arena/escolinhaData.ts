import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PayMethod } from "./agendaData";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface Teacher { id: string; name: string; phone: string | null; active: boolean }
export interface ArenaClass {
  id: string; name: string; sport: string; teacher_id: string | null; court_id: string;
  weekday: number; start_time: string; end_time: string; capacity: number; monthly_price: number; active: boolean;
  teacher?: { id: string; name: string } | null;
}
export interface Student {
  id: string; name: string; phone: string | null; birthdate: string | null;
  guardian_name: string | null; guardian_phone: string | null; notes: string | null; active: boolean; created_at: string;
}
export type EnrollStatus = "ativa" | "espera" | "cancelada";
export interface Enrollment {
  id: string; student_id: string; class_id: string; status: EnrollStatus; monthly_price: number; due_day: number; started_on: string;
  student?: Pick<Student, "id" | "name" | "phone" | "guardian_name" | "guardian_phone"> | null;
  class?: Pick<ArenaClass, "id" | "name" | "weekday" | "start_time" | "end_time"> | null;
}
export type FeeStatus = "pendente" | "pago" | "isento";
export interface Fee {
  id: string; enrollment_id: string; student_id: string; class_id: string; ref_month: string; due_date: string;
  amount: number; status: FeeStatus; paid_at: string | null; payment_method: PayMethod | null;
  student?: Pick<Student, "id" | "name" | "phone" | "guardian_name" | "guardian_phone"> | null;
  class?: Pick<ArenaClass, "id" | "name"> | null;
}

export const SPORTS = ["Vôlei", "Futevôlei", "Beach Tennis", "Peteca", "Altinha"];
export const SPORT_COLOR: Record<string, string> = {
  "Vôlei": "hsl(var(--gold))",
  "Futevôlei": "hsl(var(--court-orange))",
  "Beach Tennis": "hsl(var(--success))",
};
export const sportColor = (s: string) => SPORT_COLOR[s] ?? "hsl(var(--plum))";

const n = <T extends Record<string, unknown>>(x: T, keys: string[]) => {
  const o = { ...x } as Record<string, unknown>;
  for (const k of keys) if (o[k] != null) o[k] = Number(o[k]);
  return o as T;
};

export const schoolKeys = {
  all: ["arena", "school"] as const,
  teachers: ["arena", "school", "teachers"] as const,
  classes: ["arena", "school", "classes"] as const,
  students: ["arena", "school", "students"] as const,
  enrollments: ["arena", "school", "enrollments"] as const,
  fees: (month: string) => ["arena", "school", "fees", month] as const,
  attendance: (classId: string, date: string) => ["arena", "school", "att", classId, date] as const,
};

export function useTeachers() {
  return useQuery({
    queryKey: schoolKeys.teachers,
    queryFn: async (): Promise<Teacher[]> => {
      const { data, error } = await db.from("arena_teachers").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60_000,
  });
}

/** Turmas ativas: também usadas pela agenda (as aulas ocupam a quadra). */
export function useClasses() {
  return useQuery({
    queryKey: schoolKeys.classes,
    queryFn: async (): Promise<ArenaClass[]> => {
      const { data, error } = await db.from("arena_classes").select("*, teacher:arena_teachers(id, name)").eq("active", true).order("weekday").order("start_time");
      if (error) throw error;
      return (data ?? []).map((c: ArenaClass) => n(c as unknown as Record<string, unknown>, ["monthly_price", "capacity"]) as unknown as ArenaClass);
    },
    staleTime: 5 * 60_000,
  });
}

export function useStudents() {
  return useQuery({
    queryKey: schoolKeys.students,
    queryFn: async (): Promise<Student[]> => {
      const { data, error } = await db.from("arena_students").select("*").eq("active", true).order("name");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
}

export function useEnrollments() {
  return useQuery({
    queryKey: schoolKeys.enrollments,
    queryFn: async (): Promise<Enrollment[]> => {
      const { data, error } = await db.from("arena_enrollments")
        .select("*, student:arena_students(id, name, phone, guardian_name, guardian_phone), class:arena_classes(id, name, weekday, start_time, end_time)")
        .neq("status", "cancelada").order("created_at");
      if (error) throw error;
      return (data ?? []).map((e: Enrollment) => n(e as unknown as Record<string, unknown>, ["monthly_price"]) as unknown as Enrollment);
    },
    staleTime: 60_000,
  });
}

/** Mensalidades do mês (gera as que faltam antes de listar). */
export function useFees(month: string) {
  return useQuery({
    queryKey: schoolKeys.fees(month),
    queryFn: async (): Promise<Fee[]> => {
      await db.rpc("arena_generate_fees", { p_month: month });
      const { data, error } = await db.from("arena_fees")
        .select("*, student:arena_students(id, name, phone, guardian_name, guardian_phone), class:arena_classes(id, name)")
        .eq("ref_month", month).order("due_date");
      if (error) throw error;
      return (data ?? []).map((f: Fee) => n(f as unknown as Record<string, unknown>, ["amount"]) as unknown as Fee);
    },
    staleTime: 30_000,
  });
}

export function useAttendance(classId: string | null, date: string) {
  return useQuery({
    queryKey: schoolKeys.attendance(classId ?? "", date),
    enabled: !!classId && /^\d{4}-\d{2}-\d{2}$/.test(date),
    queryFn: async (): Promise<Record<string, boolean>> => {
      const { data, error } = await db.from("arena_attendance").select("student_id, present").eq("class_id", classId).eq("date", date);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((a: { student_id: string; present: boolean }) => [a.student_id, a.present]));
    },
  });
}

function useInv() {
  const qc = useQueryClient();
  return () => { void qc.invalidateQueries({ queryKey: schoolKeys.all }); void qc.invalidateQueries({ queryKey: ["arena", "bookings"] }); };
}

const mutation = <T,>(fn: (v: T) => Promise<unknown>) => () => {
  const inv = useInv();
  return useMutation({ mutationFn: fn, onSuccess: inv });
};

export const useSaveTeacher = mutation(async (t: Partial<Teacher> & { name: string }) => {
  const payload = { name: t.name.trim(), phone: t.phone || null };
  const { error } = t.id ? await db.from("arena_teachers").update(payload).eq("id", t.id) : await db.from("arena_teachers").insert(payload);
  if (error) throw error;
});

export const useSaveClass = mutation(async (c: Partial<ArenaClass> & { name: string }) => {
  const { id, teacher: _t, ...rest } = c;
  const { error } = id ? await db.from("arena_classes").update(rest).eq("id", id) : await db.from("arena_classes").insert(rest);
  if (error) throw error;
});

export function useSaveStudent() {
  const inv = useInv();
  return useMutation({
    mutationFn: async (s: Partial<Student> & { name: string }): Promise<Student> => {
      const payload = {
        name: s.name.trim(), phone: s.phone || null, birthdate: s.birthdate || null,
        guardian_name: s.guardian_name || null, guardian_phone: s.guardian_phone || null, notes: s.notes || null,
      };
      const q = s.id ? db.from("arena_students").update(payload).eq("id", s.id) : db.from("arena_students").insert(payload);
      const { data, error } = await q.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: inv,
  });
}

export const useEnroll = mutation(async (e: { student_id: string; class_id: string; status: EnrollStatus; monthly_price: number; due_day: number }) => {
  const { error } = await db.from("arena_enrollments").insert(e);
  if (error) throw error;
});

export const useUpdateEnrollment = mutation(async ({ id, ...patch }: Partial<Enrollment> & { id: string }) => {
  const clean = { ...patch } as Record<string, unknown>;
  delete clean.student; delete clean.class;
  const { error } = await db.from("arena_enrollments").update(clean).eq("id", id);
  if (error) throw error;
});

export const useUpdateFee = mutation(async ({ id, ...patch }: Partial<Fee> & { id: string }) => {
  const clean = { ...patch } as Record<string, unknown>;
  delete clean.student; delete clean.class;
  const { error } = await db.from("arena_fees").update(clean).eq("id", id);
  if (error) throw error;
});

export const useSaveAttendance = mutation(async ({ classId, date, marks }: { classId: string; date: string; marks: Record<string, boolean> }) => {
  const rows = Object.entries(marks).map(([student_id, present]) => ({ class_id: classId, student_id, date, present }));
  if (!rows.length) return;
  const { error } = await db.from("arena_attendance").upsert(rows, { onConflict: "class_id,student_id,date" });
  if (error) throw error;
});

export const monthStart = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
export const monthLabel = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
export const addMonths = (iso: string, k: number) => { const d = new Date(iso + "T12:00:00"); d.setMonth(d.getMonth() + k); return monthStart(d); };
