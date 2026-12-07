import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, type TicketCategory, type TicketPriority } from "@/types";
import { useData } from "@/store/derived";
import { createTicket } from "@/store/actions";
import { fullName } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function TicketFormModal({
  open,
  onOpenChange,
  defaultLearnerId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  defaultLearnerId?: string;
  onCreated?: (ticketId: string) => void;
}) {
  const { db } = useData();
  const [learnerQuery, setLearnerQuery] = useState("");
  const [learnerId, setLearnerId] = useState("");
  const [category, setCategory] = useState<TicketCategory>("Academic");
  const [priority, setPriority] = useState<TicketPriority>("Medium");
  const [ownerId, setOwnerId] = useState("none");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");

  const supportStaff = useMemo(
    () => db.faculty.filter((f) => f.role === "Support Officer" || f.role === "Learner Success Coordinator" || f.role === "Program Manager"),
    [db.faculty],
  );

  useEffect(() => {
    if (!open) return;
    setLearnerId(defaultLearnerId ?? db.learners[0]?.id ?? "");
    setLearnerQuery("");
    setCategory("Academic");
    setPriority("Medium");
    setOwnerId(supportStaff[0]?.id ?? "none");
    setSubject("");
    setDescription("");
  }, [open, defaultLearnerId, db.learners, supportStaff]);

  const matchingLearners = useMemo(() => {
    const q = learnerQuery.trim().toLowerCase();
    const list = q
      ? db.learners.filter((l) => `${l.id} ${l.firstName} ${l.lastName} ${l.email}`.toLowerCase().includes(q))
      : db.learners;
    const picked = learnerId ? db.learners.find((l) => l.id === learnerId) : undefined;
    const top = list.slice(0, 40);
    if (picked && !top.some((l) => l.id === picked.id)) return [picked, ...top];
    return top;
  }, [db.learners, learnerQuery, learnerId]);

  const slaHours = db.settings.sla[priority];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = createTicket({
      learnerId,
      category,
      priority,
      ownerId: ownerId === "none" ? null : ownerId,
      subject,
      description,
    });
    if (!res.ok) return toast.error(res.error);
    toast.success(`Ticket ${res.value.id} created`);
    onCreated?.(res.value.id);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Create support ticket</DialogTitle>
          <DialogDescription>Resolution SLA deadline is automatically calculated from priority ({slaHours} hours for {priority}).</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {!defaultLearnerId && (
            <div className="space-y-1.5">
              <Label>Learner *</Label>
              <Input
                value={learnerQuery}
                onChange={(e) => setLearnerQuery(e.target.value)}
                placeholder="Filter learner by name, ID or email…"
                className="h-8 text-xs"
              />
              <Select value={learnerId} onValueChange={setLearnerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select learner" />
                </SelectTrigger>
                <SelectContent>
                  {matchingLearners.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.id} — {fullName(l)} ({l.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Category *</Label>
              <Select value={category} onValueChange={(v) => setCategory(v as TicketCategory)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Priority *</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as TicketPriority)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TICKET_PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p} ({db.settings.sla[p]}h SLA)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label>Assigned owner</Label>
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger>
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {supportStaff.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tk-subject">Subject *</Label>
            <Input id="tk-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary of the issue" />
          </div>

          <div className="space-y-1">
            <Label htmlFor="tk-desc">Description *</Label>
            <Textarea id="tk-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Details reported by the learner or coordinator…" />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Create ticket</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
