import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import type { Learner } from "@/types";
import { useData } from "@/store/derived";
import { advanceOnboarding, createLearner, updateLearner } from "@/store/actions";
import { findDuplicates } from "@/lib/csvImport";
import { isValidEmail, isValidPhone } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/controls";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  learner?: Learner | null;
  onSaved?: (learnerId: string) => void;
}

export function LearnerFormModal({ open, onOpenChange, learner, onSaved }: Props) {
  const { db } = useData();
  const isEdit = !!learner;

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [dob, setDob] = useState("");
  const [universityId, setUniversityId] = useState("");
  const [programId, setProgramId] = useState("");
  const [ownerId, setOwnerId] = useState("none");
  const [status, setStatus] = useState<Learner["status"]>("Active");
  const [notes, setNotes] = useState("");
  const [enrolNow, setEnrolNow] = useState(false);
  const [cohortId, setCohortId] = useState("none");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (learner) {
      setFirstName(learner.firstName);
      setLastName(learner.lastName);
      setEmail(learner.email);
      setPhone(learner.phone);
      setCity(learner.city);
      setDob(learner.dateOfBirth ? learner.dateOfBirth.slice(0, 10) : "");
      setUniversityId(learner.universityId);
      setProgramId(learner.programId);
      setOwnerId(learner.ownerId ?? "none");
      setStatus(learner.status);
      setNotes(learner.notes);
      setEnrolNow(false);
      setCohortId(learner.cohortId ?? "none");
    } else {
      const u0 = db.universities[0]?.id ?? "";
      const p0 = db.programs.find((p) => p.universityId === u0)?.id ?? db.programs[0]?.id ?? "";
      const owner0 = db.faculty.find((f) => f.role === "Learner Success Coordinator" && f.universityId === u0)?.id ?? "none";
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setCity("");
      setDob("");
      setUniversityId(u0);
      setProgramId(p0);
      setOwnerId(owner0);
      setStatus("Active");
      setNotes("");
      setEnrolNow(false);
      setCohortId("none");
    }
    setErrors({});
  }, [open, learner, db.universities, db.programs, db.faculty]);

  const programs = useMemo(() => db.programs.filter((p) => p.universityId === universityId), [db.programs, universityId]);
  const cohorts = useMemo(() => db.cohorts.filter((c) => c.programId === programId), [db.cohorts, programId]);
  const staff = useMemo(
    () => db.faculty.filter((f) => f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );

  const duplicates = useMemo(() => {
    if (!email && !phone && !firstName) return [];
    return findDuplicates({ email, phone, firstName, lastName, dateOfBirth: dob || null }, db.learners, learner?.id);
  }, [email, phone, firstName, lastName, dob, db.learners, learner?.id]);

  function handleUniChange(u: string) {
    setUniversityId(u);
    const p = db.programs.find((x) => x.universityId === u)?.id ?? "";
    setProgramId(p);
    setCohortId("none");
  }

  function handleProgramChange(p: string) {
    setProgramId(p);
    setCohortId("none");
  }

  function validate() {
    const e: Record<string, string> = {};
    if (!firstName.trim()) e.firstName = "First name is required";
    if (!lastName.trim()) e.lastName = "Last name is required";
    if (!email.trim()) e.email = "Email is required";
    else if (!isValidEmail(email)) e.email = "Enter a valid email address";
    if (!phone.trim()) e.phone = "Phone number is required";
    else if (!isValidPhone(phone)) e.phone = "Enter a valid 10–13 digit phone number";
    if (!universityId) e.universityId = "Select a university";
    if (!programId) e.programId = "Select a programme";
    if (!isEdit && duplicates.some((d) => d.reason === "Same email address")) {
      e.email = `Email already belongs to ${duplicates[0]!.learner.id}`;
    }
    if (!isEdit && enrolNow && cohortId === "none") e.cohortId = "Select a cohort to allocate";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    if (isEdit && learner) {
      const r = updateLearner(learner.id, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        city: city.trim(),
        dateOfBirth: dob ? new Date(dob).toISOString() : null,
        universityId,
        programId,
        ownerId: ownerId === "none" ? null : ownerId,
        status,
        notes: notes.trim(),
      });
      if (!r.ok) return toast.error(r.error);
      toast.success(`Updated ${firstName} ${lastName}`);
      onSaved?.(learner.id);
      onOpenChange(false);
    } else {
      const r = createLearner({
        firstName,
        lastName,
        email,
        phone,
        city,
        dateOfBirth: dob ? new Date(dob).toISOString() : null,
        universityId,
        programId,
        ownerId: ownerId === "none" ? null : ownerId,
        status,
        notes,
      });
      if (!r.ok) return toast.error(r.error);
      if (enrolNow && cohortId !== "none") {
        advanceOnboarding([r.value.id], "cohortAllocation", cohortId);
      }
      toast.success(`Created learner ${r.value.id} (${firstName} ${lastName})`);
      onSaved?.(r.value.id);
      onOpenChange(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit learner · ${learner!.id}` : "Add new learner"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Changes immediately update learner profile, directory, and derived metrics."
              : "Register a learner in Learner360. They begin at the Registration onboarding step."}
          </DialogDescription>
        </DialogHeader>

        {duplicates.length > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-medium">Possible duplicate detected:</span> {duplicates[0]!.reason} matches{" "}
              <span className="font-semibold">
                {duplicates[0]!.learner.id} ({duplicates[0]!.learner.firstName} {duplicates[0]!.learner.lastName})
              </span>
              .
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="lf-first">First name *</Label>
              <Input id="lf-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} placeholder="e.g. Meera" />
              {errors.firstName && <p className="text-[11px] text-red-600">{errors.firstName}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="lf-last">Last name *</Label>
              <Input id="lf-last" value={lastName} onChange={(e) => setLastName(e.target.value)} placeholder="e.g. Nair" />
              {errors.lastName && <p className="text-[11px] text-red-600">{errors.lastName}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="lf-email">Email address *</Label>
              <Input id="lf-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="meera.nair@mail.com" />
              {errors.email && <p className="text-[11px] text-red-600">{errors.email}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="lf-phone">Phone number *</Label>
              <Input id="lf-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98450 12345" />
              {errors.phone && <p className="text-[11px] text-red-600">{errors.phone}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="lf-city">City</Label>
              <Input id="lf-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Bengaluru" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="lf-dob">Date of birth</Label>
              <Input id="lf-dob" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>University *</Label>
              <Select value={universityId} onValueChange={handleUniChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select university" />
                </SelectTrigger>
                <SelectContent>
                  {db.universities.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.universityId && <p className="text-[11px] text-red-600">{errors.universityId}</p>}
            </div>
            <div className="space-y-1">
              <Label>Programme *</Label>
              <Select value={programId} onValueChange={handleProgramChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select programme" />
                </SelectTrigger>
                <SelectContent>
                  {programs.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.programId && <p className="text-[11px] text-red-600">{errors.programId}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Follow-up owner</Label>
              <Select value={ownerId} onValueChange={setOwnerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {staff.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      {f.name} ({f.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Record status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as Learner["status"])}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Deferred">Deferred</SelectItem>
                  <SelectItem value="Withdrawn">Withdrawn</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {!isEdit && (
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <Checkbox checked={enrolNow} onCheckedChange={(v) => setEnrolNow(!!v)} />
                Fast-track: verify documents, confirm enrolment, and allocate to a cohort now
              </label>
              {enrolNow && (
                <div className="space-y-1">
                  <Label>Cohort *</Label>
                  <Select value={cohortId} onValueChange={setCohortId}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Choose cohort" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Select cohort…</SelectItem>
                      {cohorts.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.cohortId && <p className="text-[11px] text-red-600">{errors.cohortId}</p>}
                </div>
              )}
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="lf-notes">Internal notes</Label>
            <Textarea id="lf-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Scholarship details, enrolment context, special requests…" />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">{isEdit ? "Save changes" : "Add learner"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
