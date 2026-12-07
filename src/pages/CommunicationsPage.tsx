import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Edit, FileText, Info, Mail, PhoneCall, Plus, Search, Send, Trash2 } from "lucide-react";
import type { CommunicationChannel, MessageTemplate, TemplateCategory } from "@/types";
import { useData } from "@/store/derived";
import { deleteTemplate, logInteraction, saveTemplate, sendCommunication } from "@/store/actions";
import { renderTemplate, TEMPLATE_VARIABLES } from "@/lib/templates";
import { fmtDateTime, fullName } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input, Label, Textarea } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog, EmptyState, PageHeader, Pagination } from "@/components/shared/common";
import { DeliveryBadge } from "@/components/shared/status-badges";

const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  "Welcome",
  "Attendance warning",
  "Assignment reminder",
  "Inactivity follow-up",
  "Certification notification",
  "Custom",
];

export function CommunicationsPage() {
  const { db, idx } = useData();

  // Compose state
  const [audience, setAudience] = useState("high_risk");
  const [singleLearnerId, setSingleLearnerId] = useState(db.learners[0]?.id ?? "");
  const [cohortId, setCohortId] = useState(db.cohorts[0]?.id ?? "");
  const [templateId, setTemplateId] = useState(db.templates[0]?.id ?? "custom");
  const [channel, setChannel] = useState<CommunicationChannel>(db.templates[0]?.channel ?? "Email");
  const [subject, setSubject] = useState(db.templates[0]?.subject ?? "");
  const [body, setBody] = useState(db.templates[0]?.body ?? "");

  // Log state
  const [logSearch, setLogSearch] = useState("");
  const [modeFilter, setModeFilter] = useState("all");
  const [logPage, setLogPage] = useState(1);

  // Record interaction dialog
  const [recordOpen, setRecordOpen] = useState(false);
  const [recLearnerId, setRecLearnerId] = useState(db.learners[0]?.id ?? "");
  const [recChannel, setRecChannel] = useState<CommunicationChannel>("Phone call");
  const [recDir, setRecDir] = useState<"Outbound" | "Inbound">("Outbound");
  const [recSubject, setRecSubject] = useState("");
  const [recBody, setRecBody] = useState("");
  const [recOutcome, setRecOutcome] = useState("");

  // Template editor dialog
  const [tplModal, setTplModal] = useState<Partial<MessageTemplate> | null>(null);
  const [deleteTplId, setDeleteTplId] = useState<string | null>(null);

  const recipients = useMemo(() => {
    if (audience === "single") {
      const l = idx.learnerById.get(singleLearnerId);
      return l ? [l] : [];
    }
    if (audience === "cohort") return db.learners.filter((l) => l.cohortId === cohortId && l.status === "Active");
    return db.learners.filter((l) => {
      const s = idx.stats.get(l.id)!;
      if (audience === "high_risk") return s.risk === "High";
      if (audience === "medium_risk") return s.risk === "Medium";
      if (audience === "onboarding") return l.status === "Active" && !s.onboardingComplete;
      if (audience === "cert_eligible") return s.certificationStatus === "Eligible";
      return false;
    });
  }, [audience, singleLearnerId, cohortId, db.learners, idx]);

  const previewLearner = recipients[0];

  function selectTemplate(id: string) {
    setTemplateId(id);
    if (id === "custom") return;
    const t = db.templates.find((x) => x.id === id);
    if (t) {
      setChannel(t.channel);
      setSubject(t.subject);
      setBody(t.body);
    }
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const r = sendCommunication({
      learnerIds: recipients.map((l) => l.id),
      channel,
      templateId: templateId === "custom" ? null : templateId,
      subject,
      body,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success(`Simulated ${channel} prepared & logged for ${r.value} recipient${r.value > 1 ? "s" : ""}`);
  }

  const filteredLog = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return db.communications.filter((c) => {
      if (modeFilter !== "all" && c.mode !== modeFilter) return false;
      if (q) {
        const l = idx.learnerById.get(c.learnerId);
        const hay = `${c.subject} ${c.body} ${c.channel} ${c.sentBy} ${l ? fullName(l) : ""} ${c.learnerId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.communications, modeFilter, logSearch, idx.learnerById]);

  function handleSaveTpl(e: React.FormEvent) {
    e.preventDefault();
    if (!tplModal) return;
    const r = saveTemplate({
      id: tplModal.id,
      name: tplModal.name ?? "",
      category: tplModal.category ?? "Custom",
      channel: tplModal.channel ?? "Email",
      subject: tplModal.subject ?? "",
      body: tplModal.body ?? "",
    });
    if (!r.ok) return toast.error(r.error);
    toast.success(`Saved template "${r.value.name}"`);
    setTplModal(null);
  }

  function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    const r = logInteraction({
      learnerId: recLearnerId,
      channel: recChannel,
      direction: recDir,
      subject: recSubject,
      body: recBody,
      outcome: recOutcome.trim() || undefined,
    });
    if (!r.ok) return toast.error(r.error);
    toast.success("Interaction recorded in communication log");
    setRecSubject("");
    setRecBody("");
    setRecOutcome("");
    setRecordOpen(false);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Communication Centre"
        description="Manage outreach templates, prepare targeted learner communications, and record manual interactions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setRecordOpen(true)}>
              <PhoneCall className="h-3.5 w-3.5" /> Record interaction
            </Button>
            <Button
              size="sm"
              onClick={() =>
                setTplModal({ name: "", category: "Custom", channel: "Email", subject: "", body: "Hi {{firstName}},\n\n" })
              }
            >
              <Plus className="h-3.5 w-3.5" /> New template
            </Button>
          </>
        }
      />

      {/* Demo mode clarity banner */}
      <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900">
        <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <strong>Demo Mode Delivery Notice:</strong> Outbound messages prepared here are <strong>simulated</strong> and stored in the learner&apos;s CRM communication log tagged as{" "}
          <Badge variant="warning" className="mx-0.5">Simulated (Demo)</Badge> — no external emails or SMS are sent. Staff-logged calls and meetings are tagged separately as{" "}
          <Badge variant="secondary" className="mx-0.5">Recorded interaction</Badge>.
        </div>
      </div>

      <Tabs defaultValue="compose">
        <TabsList>
          <TabsTrigger value="compose">Prepare &amp; Send</TabsTrigger>
          <TabsTrigger value="templates">Templates ({db.templates.length})</TabsTrigger>
          <TabsTrigger value="log">Communication Log ({db.communications.length})</TabsTrigger>
        </TabsList>

        {/* 1. COMPOSE */}
        <TabsContent value="compose">
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Prepare outreach message</CardTitle>
                <CardDescription>Select a learner or target segment, pick a template, and preview personalised variables.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSend} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Recipient audience</Label>
                      <Select value={audience} onValueChange={setAudience}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="high_risk">High-risk learners</SelectItem>
                          <SelectItem value="medium_risk">Medium-risk learners</SelectItem>
                          <SelectItem value="onboarding">Onboarding incomplete</SelectItem>
                          <SelectItem value="cert_eligible">Certification eligible</SelectItem>
                          <SelectItem value="cohort">Specific cohort</SelectItem>
                          <SelectItem value="single">Single learner</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {audience === "cohort" && (
                      <div className="space-y-1">
                        <Label>Cohort</Label>
                        <Select value={cohortId} onValueChange={setCohortId}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {db.cohorts.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {audience === "single" && (
                      <div className="space-y-1">
                        <Label>Learner</Label>
                        <Select value={singleLearnerId} onValueChange={setSingleLearnerId}>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {db.learners.slice(0, 60).map((l) => (
                              <SelectItem key={l.id} value={l.id}>
                                {l.id} — {fullName(l)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Template</Label>
                      <Select value={templateId} onValueChange={selectTemplate}>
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
                    <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
                  </div>

                  <div className="space-y-1">
                    <Label>Message body</Label>
                    <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} />
                    <div className="flex flex-wrap gap-1 pt-1">
                      {TEMPLATE_VARIABLES.slice(0, 8).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setBody((b) => `${b}{{${v}}}`)}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-100"
                        >
                          {`{{${v}}}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      Matched audience: <strong className="text-slate-900">{recipients.length}</strong> learner{recipients.length === 1 ? "" : "s"}
                    </span>
                    <Button type="submit" disabled={recipients.length === 0}>
                      <Send className="h-3.5 w-3.5" /> Simulate send ({recipients.length})
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Personalised live preview</CardTitle>
                <CardDescription>
                  {previewLearner ? `Sample recipient: ${fullName(previewLearner)} (${previewLearner.id})` : "No recipients matched"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {previewLearner ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <Badge variant="outline">{channel}</Badge>
                      <DeliveryBadge mode="simulated" />
                    </div>
                    <div className="text-slate-500">
                      To: <span className="text-slate-800 font-medium">{fullName(previewLearner)} &lt;{previewLearner.email}&gt;</span>
                    </div>
                    <div className="font-semibold text-slate-900 border-b border-slate-200 pb-2">
                      {renderTemplate(subject, previewLearner, idx, db) || "(No subject)"}
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-slate-700 leading-relaxed">
                      {renderTemplate(body, previewLearner, idx, db)}
                    </pre>
                  </div>
                ) : (
                  <EmptyState icon={<Mail className="h-5 w-5" />} title="No matching recipients" />
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 2. TEMPLATES */}
        <TabsContent value="templates">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {db.templates.map((t) => (
              <Card key={t.id} className="flex flex-col">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle>{t.name}</CardTitle>
                      <CardDescription>{t.category}</CardDescription>
                    </div>
                    <Badge variant="outline">{t.channel}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-medium text-slate-800 truncate">{t.subject}</div>
                    <p className="text-slate-500 line-clamp-4 whitespace-pre-wrap">{t.body}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <Button variant="ghost" size="xs" onClick={() => setTplModal(t)}>
                      <Edit className="h-3.5 w-3.5" /> Edit
                    </Button>
                    <Button variant="ghost" size="xs" className="text-red-600" onClick={() => setDeleteTplId(t.id)}>
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* 3. LOG */}
        <TabsContent value="log">
          <Card className="overflow-hidden">
            <div className="p-3 border-b border-slate-100 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input value={logSearch} onChange={(e) => { setLogSearch(e.target.value); setLogPage(1); }} placeholder="Search recipient, subject, staff…" className="h-8 pl-8 text-xs" />
              </div>
              <Select value={modeFilter} onValueChange={(v) => { setModeFilter(v); setLogPage(1); }}>
                <SelectTrigger className="h-8 w-48 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All delivery modes</SelectItem>
                  <SelectItem value="simulated">Simulated (Demo)</SelectItem>
                  <SelectItem value="recorded">Recorded interactions</SelectItem>
                  <SelectItem value="delivered">Delivered (Live)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {filteredLog.length === 0 ? (
              <EmptyState icon={<FileText className="h-5 w-5" />} title="No communications logged" />
            ) : (
              <>
                <div className="divide-y divide-slate-100">
                  {filteredLog.slice((logPage - 1) * 15, logPage * 15).map((c) => {
                    const learner = idx.learnerById.get(c.learnerId);
                    return (
                      <div key={c.id} className="px-4 py-3 space-y-1 hover:bg-slate-50/60">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            {learner ? (
                              <Link to={`/learners/${learner.id}`} className="text-xs font-semibold text-blue-600 hover:underline">
                                {fullName(learner)} ({learner.id})
                              </Link>
                            ) : (
                              <span className="text-xs font-semibold text-slate-700">{c.learnerId}</span>
                            )}
                            <span className="text-sm font-medium text-slate-900">{c.subject}</span>
                            <Badge variant="outline">{c.channel}</Badge>
                            <DeliveryBadge mode={c.mode} />
                          </div>
                          <span className="text-xs text-slate-500">{fmtDateTime(c.sentAt)}</span>
                        </div>
                        <p className="text-xs text-slate-600 line-clamp-2">{c.body}</p>
                        <div className="text-[11px] text-slate-400">
                          {c.direction} · By {c.sentBy}
                          {c.outcome ? ` · Outcome: ${c.outcome}` : ""}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Pagination page={logPage} pageSize={15} total={filteredLog.length} onPageChange={setLogPage} />
              </>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Template editor modal */}
      <Dialog open={!!tplModal} onOpenChange={(o) => !o && setTplModal(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{tplModal?.id ? "Edit template" : "Create communication template"}</DialogTitle>
          </DialogHeader>
          {tplModal && (
            <form onSubmit={handleSaveTpl} className="space-y-3">
              <div className="space-y-1">
                <Label>Template name *</Label>
                <Input value={tplModal.name ?? ""} onChange={(e) => setTplModal({ ...tplModal, name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Category</Label>
                  <Select value={tplModal.category ?? "Custom"} onValueChange={(v) => setTplModal({ ...tplModal, category: v as TemplateCategory })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TEMPLATE_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Channel</Label>
                  <Select value={tplModal.channel ?? "Email"} onValueChange={(v) => setTplModal({ ...tplModal, channel: v as CommunicationChannel })}>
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
                <Input value={tplModal.subject ?? ""} onChange={(e) => setTplModal({ ...tplModal, subject: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Body *</Label>
                <Textarea value={tplModal.body ?? ""} onChange={(e) => setTplModal({ ...tplModal, body: e.target.value })} rows={5} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setTplModal(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save template</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Record interaction modal */}
      <Dialog open={recordOpen} onOpenChange={setRecordOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record manual interaction</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecord} className="space-y-3">
            <div className="space-y-1">
              <Label>Learner</Label>
              <Select value={recLearnerId} onValueChange={setRecLearnerId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.learners.slice(0, 60).map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.id} — {fullName(l)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Channel</Label>
                <Select value={recChannel} onValueChange={(v) => setRecChannel(v as CommunicationChannel)}>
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
                <Select value={recDir} onValueChange={(v) => setRecDir(v as "Outbound" | "Inbound")}>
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
              <Label>Subject *</Label>
              <Input value={recSubject} onChange={(e) => setRecSubject(e.target.value)} placeholder="e.g. Counselling call on missing assignments" />
            </div>
            <div className="space-y-1">
              <Label>Notes</Label>
              <Textarea value={recBody} onChange={(e) => setRecBody(e.target.value)} rows={3} />
            </div>
            <div className="space-y-1">
              <Label>Outcome</Label>
              <Input value={recOutcome} onChange={(e) => setRecOutcome(e.target.value)} placeholder="e.g. Agreed to submit by Friday" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save interaction</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTplId}
        onOpenChange={(o) => !o && setDeleteTplId(null)}
        title="Delete template?"
        description="Existing communication logs using this template will not be affected."
        confirmLabel="Delete template"
        destructive
        onConfirm={() => {
          if (!deleteTplId) return;
          deleteTemplate(deleteTplId);
          toast.success("Template deleted");
          setDeleteTplId(null);
        }}
      />
    </div>
  );
}
