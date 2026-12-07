import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Info, Send } from "lucide-react";
import type { CommunicationChannel, TemplateCategory } from "@/types";
import { useData } from "@/store/derived";
import { logInteraction, sendCommunication } from "@/store/actions";
import { renderTemplate } from "@/lib/templates";
import { fullName } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function ComposeMessageModal({
  open,
  onOpenChange,
  learnerIds,
  defaultCategory,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  learnerIds: string[];
  defaultCategory?: TemplateCategory;
}) {
  const { db, idx } = useData();
  const [tab, setTab] = useState<"compose" | "log">("compose");
  const [templateId, setTemplateId] = useState<string>("custom");
  const [channel, setChannel] = useState<CommunicationChannel>("Email");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [direction, setDirection] = useState<"Outbound" | "Inbound">("Outbound");
  const [outcome, setOutcome] = useState("");

  const recipients = useMemo(() => learnerIds.map((id) => idx.learnerById.get(id)).filter(Boolean), [learnerIds, idx.learnerById]);
  const previewLearner = recipients[0];

  useEffect(() => {
    if (!open) return;
    setTab("compose");
    const tpl = defaultCategory ? db.templates.find((t) => t.category === defaultCategory) : db.templates[0];
    if (tpl) {
      setTemplateId(tpl.id);
      setChannel(tpl.channel);
      setSubject(tpl.subject);
      setBody(tpl.body);
    } else {
      setTemplateId("custom");
      setChannel("Email");
      setSubject("");
      setBody("");
    }
    setDirection("Outbound");
    setOutcome("");
  }, [open, defaultCategory, db.templates]);

  function applyTemplate(id: string) {
    setTemplateId(id);
    if (id === "custom") return;
    const tpl = db.templates.find((t) => t.id === id);
    if (tpl) {
      setChannel(tpl.channel);
      setSubject(tpl.subject);
      setBody(tpl.body);
    }
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const r = sendCommunication({
      learnerIds,
      channel,
      templateId: templateId === "custom" ? null : templateId,
      subject,
      body,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success(`Simulated ${channel} logged for ${r.value} learner${r.value > 1 ? "s" : ""}`);
    onOpenChange(false);
  }

  function handleLog(e: React.FormEvent) {
    e.preventDefault();
    if (!previewLearner) return;
    const r = logInteraction({
      learnerId: previewLearner.id,
      channel,
      direction,
      subject,
      body,
      outcome: outcome.trim() || undefined,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success(`Interaction recorded for ${fullName(previewLearner)}`);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {recipients.length === 1 && previewLearner
              ? `Message ${fullName(previewLearner)} (${previewLearner.id})`
              : `Message ${recipients.length} selected learners`}
          </DialogTitle>
          <DialogDescription>Prepare templated outreach or record an offline interaction in the communication log.</DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "compose" | "log")}>
          <TabsList>
            <TabsTrigger value="compose">Prepare & send (Simulated)</TabsTrigger>
            {recipients.length === 1 && <TabsTrigger value="log">Record interaction</TabsTrigger>}
          </TabsList>

          <TabsContent value="compose">
            <form onSubmit={handleSend} className="space-y-3">
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50/90 px-3 py-2 text-xs text-amber-900">
                <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Demo Mode simulation:</strong> Messages are stored in the CRM communication log as <em>Simulated (Demo)</em> and are not transmitted to external email/SMS gateways.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Template</Label>
                  <Select value={templateId} onValueChange={applyTemplate}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="custom">Custom message</SelectItem>
                      {db.templates.map((t) => (
                        <SelectItem key={t.id} value={t.id}>
                          {t.name} ({t.category})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Channel</Label>
                  <Select value={channel} onValueChange={(v) => setChannel(v as CommunicationChannel)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Email">Email</SelectItem>
                      <SelectItem value="SMS">SMS</SelectItem>
                      <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <Label>Subject</Label>
                <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject line (supports {{firstName}}, {{cohort}}…)" />
              </div>

              <div className="space-y-1">
                <Label>Message body</Label>
                <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={5} />
              </div>

              {previewLearner && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                  <div className="font-semibold text-slate-600">
                    Live preview for {fullName(previewLearner)} ({previewLearner.email})
                  </div>
                  <div className="font-medium text-slate-900">{renderTemplate(subject, previewLearner, idx, db)}</div>
                  <pre className="whitespace-pre-wrap font-sans text-slate-600 leading-relaxed">{renderTemplate(body, previewLearner, idx, db)}</pre>
                </div>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit">
                  <Send className="h-3.5 w-3.5" /> Simulate send ({recipients.length})
                </Button>
              </DialogFooter>
            </form>
          </TabsContent>

          {recipients.length === 1 && (
            <TabsContent value="log">
              <form onSubmit={handleLog} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Channel</Label>
                    <Select value={channel} onValueChange={(v) => setChannel(v as CommunicationChannel)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Phone call">Phone call</SelectItem>
                        <SelectItem value="Meeting">Meeting</SelectItem>
                        <SelectItem value="Email">Email</SelectItem>
                        <SelectItem value="WhatsApp">WhatsApp</SelectItem>
                        <SelectItem value="SMS">SMS</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Direction</Label>
                    <Select value={direction} onValueChange={(v) => setDirection(v as "Outbound" | "Inbound")}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Outbound">Outbound</SelectItem>
                        <SelectItem value="Inbound">Inbound</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Summary / Subject *</Label>
                  <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Attendance check-in call" />
                </div>
                <div className="space-y-1">
                  <Label>Notes</Label>
                  <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Key discussion points…" />
                </div>
                <div className="space-y-1">
                  <Label>Outcome</Label>
                  <Input value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="e.g. Learner committed to attending next session" />
                </div>
                <DialogFooter>
                  <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                    Cancel
                  </Button>
                  <Button type="submit">Record interaction</Button>
                </DialogFooter>
              </form>
            </TabsContent>
          )}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
