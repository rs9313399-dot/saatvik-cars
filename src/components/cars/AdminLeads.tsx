'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Archive, CalendarClock, Check, Clock3, MessageCircle, Phone, Plus, RefreshCw,
  RotateCcw, UserRound, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  addLeadNote, createLeadFollowUp, createManualLead, fetchLeads,
  recordLeadContact, restoreLead, updateLead, updateLeadFollowUp,
  type AdminLead, type LeadAdmin, type LeadDashboardStats, type LeadStatus,
} from '@/lib/api';
import { getWhatsAppPhone } from '@/lib/leads';
import { toast } from 'sonner';

const statuses: Array<{ value: LeadStatus; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'interested', label: 'Interested' },
  { value: 'negotiation', label: 'Negotiation' },
  { value: 'converted', label: 'Converted' },
  { value: 'lost', label: 'Lost' },
];

const sources: Array<{ value: AdminLead['source']; label: string }> = [
  { value: 'manual', label: 'Manual' },
  { value: 'phone', label: 'Phone' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'website', label: 'Website' },
  { value: 'vehicle_detail_page', label: 'Vehicle page' },
];

type ManualLeadDraft = {
  name: string;
  phone: string;
  email: string;
  carName: string;
  message: string;
  source: AdminLead['source'];
};

const emptyDraft: ManualLeadDraft = {
  name: '', phone: '', email: '', carName: '', message: '', source: 'manual',
};
const emptyStats: LeadDashboardStats = {
  total: 0,
  new: 0,
  followUpsDue: 0,
  interested: 0,
  converted: 0,
  lost: 0,
  conversionRate: 0,
};

function formatDate(value: string | null): string {
  if (!value) return 'No date set';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Invalid date'
    : new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function callHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function statusLabel(status: string): string {
  if (status === 'qualified') return 'Interested (legacy)';
  if (status === 'closed') return 'Closed (legacy)';
  return statuses.find((item) => item.value === status)?.label ?? status;
}

export default function AdminLeads() {
  const [leads, setLeads] = useState<AdminLead[]>([]);
  const [admins, setAdmins] = useState<LeadAdmin[]>([]);
  const [stats, setStats] = useState(emptyStats);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [page, setPage] = useState(1);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [draft, setDraft] = useState<ManualLeadDraft>(emptyDraft);
  const [followUpLeadId, setFollowUpLeadId] = useState<string | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpDueAt, setFollowUpDueAt] = useState('');
  const [followUpAssignee, setFollowUpAssignee] = useState('');
  const [noteLeadId, setNoteLeadId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const result = await fetchLeads(includeArchived, 1);
      setLeads(result.leads);
      setAdmins(result.admins);
      setStats(result.stats);
      setCount(result.count);
      setPage(result.page);
    } catch {
      setLoadError(true);
      toast.error('Could not load customer enquiries');
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const result = await fetchLeads(includeArchived, page + 1);
      setLeads((current) => [...current, ...result.leads]);
      setAdmins(result.admins);
      setStats(result.stats);
      setCount(result.count);
      setPage(result.page);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load more enquiries');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  const visibleLeads = useMemo(() => {
    const query = search.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (!query) return true;
      return [lead.name, lead.phone, lead.email, lead.carName, lead.message]
        .some((value) => value.toLowerCase().includes(query));
    });
  }, [leads, search, statusFilter]);

  const updateLeadField = async (
    leadId: string,
    changes: { status?: LeadStatus; assignedAdminId?: string | null; archived?: boolean },
  ) => {
    setBusyId(leadId);
    try {
      await updateLead(leadId, changes);
      await load();
      toast.success(changes.archived === false ? 'Lead restored' : changes.archived ? 'Lead archived' : 'Lead updated');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update lead');
    } finally {
      setBusyId(null);
    }
  };

  const submitManualLead = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyId('new');
    try {
      await createManualLead(draft);
      setDraft(emptyDraft);
      setShowCreateForm(false);
      await load();
      toast.success('Lead added');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add lead');
    } finally {
      setBusyId(null);
    }
  };

  const submitFollowUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!followUpLeadId) return;
    setBusyId(followUpLeadId);
    try {
      await createLeadFollowUp({
        leadId: followUpLeadId,
        note: followUpNote,
        dueAt: followUpDueAt ? new Date(followUpDueAt).toISOString() : null,
        ...(followUpAssignee ? { assignedAdminId: followUpAssignee } : {}),
      });
      setFollowUpLeadId(null);
      setFollowUpNote('');
      setFollowUpDueAt('');
      setFollowUpAssignee('');
      await load();
      toast.success('Follow-up scheduled');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not schedule follow-up');
    } finally {
      setBusyId(null);
    }
  };

  const submitNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!noteLeadId) return;
    setBusyId(noteLeadId);
    try {
      await addLeadNote(noteLeadId, note);
      setNoteLeadId(null);
      setNote('');
      await load();
      toast.success('Note added');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save note');
    } finally {
      setBusyId(null);
    }
  };

  const logContact = async (leadId: string, channel: 'phone' | 'whatsapp') => {
    setBusyId(leadId);
    try {
      await recordLeadContact(leadId, channel);
      await load();
      toast.success(`${channel === 'phone' ? 'Phone' : 'WhatsApp'} contact recorded`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not record customer contact');
    } finally {
      setBusyId(null);
    }
  };

  const changeFollowUpStatus = async (leadId: string, followUpId: string, status: 'completed' | 'cancelled') => {
    setBusyId(leadId);
    try {
      await updateLeadFollowUp(followUpId, status);
      await load();
      toast.success(status === 'completed' ? 'Follow-up completed' : 'Follow-up cancelled');
    } catch {
      toast.error('Could not update follow-up');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 bg-[#0E0D0C] p-4 text-white sm:p-5 lg:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white sm:text-2xl">Customer enquiries</h1>
          <p className="mt-1 text-sm text-[#B4B4B4]">{visibleLeads.length} shown of {count} {count === 1 ? 'lead' : 'leads'}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => void load()}
            disabled={loading}
            className="h-9 rounded-full border-[#444] px-3 text-sm text-white hover:bg-[#222]"
          >
            <RefreshCw aria-hidden="true" className={`mr-1.5 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            onClick={() => setShowCreateForm((open) => !open)}
            className="h-9 rounded-full bg-white px-4 text-sm font-medium text-black hover:bg-[#E5E5E5]"
          >
            {showCreateForm ? <X aria-hidden="true" className="mr-1.5 h-4 w-4" /> : <Plus aria-hidden="true" className="mr-1.5 h-4 w-4" />}
            {showCreateForm ? 'Cancel' : 'Add lead'}
          </Button>
        </div>
      </div>

      <section aria-label="Lead summary" className="grid grid-cols-2 overflow-hidden rounded-lg bg-[#111] sm:grid-cols-4 xl:grid-cols-7">
        {[
          ['Total leads', stats.total.toLocaleString('en-IN')],
          ['New leads', stats.new.toLocaleString('en-IN')],
          ['Follow-ups due', stats.followUpsDue.toLocaleString('en-IN')],
          ['Interested', stats.interested.toLocaleString('en-IN')],
          ['Converted', stats.converted.toLocaleString('en-IN')],
          ['Lost', stats.lost.toLocaleString('en-IN')],
          ['Conversion rate', `${stats.conversionRate}%`],
        ].map(([label, value]) => (
          <div key={label} className="border-r border-t border-[#1A1A1A] px-3 py-3 first:border-t-0 sm:border-t-0 sm:px-4">
            <p className="text-xs text-[#B4B4B4]">{label}</p>
            <p className="mt-1 text-xl font-medium tabular-nums text-white">{value}</p>
          </div>
        ))}
      </section>

      {showCreateForm && (
        <form onSubmit={submitManualLead} className="space-y-3 bg-[#181716] p-4">
          <h2 className="text-base font-medium">Add customer enquiry</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input required maxLength={120} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Customer name" aria-label="Customer name" />
            <Input required type="tel" maxLength={24} value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="Phone number" aria-label="Phone number" />
            <Input type="email" maxLength={254} value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} placeholder="Email address (optional)" aria-label="Email address" />
            <Input maxLength={160} value={draft.carName} onChange={(event) => setDraft({ ...draft, carName: event.target.value })} placeholder="Interested vehicle (optional)" aria-label="Interested vehicle" />
            <select
              value={draft.source}
              onChange={(event) => setDraft({ ...draft, source: event.target.value as AdminLead['source'] })}
              aria-label="Lead source"
              className="h-10 rounded-md border border-[#444] bg-[#111] px-3 text-sm text-white"
            >
              {sources.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}
            </select>
            <Input maxLength={1000} value={draft.message} onChange={(event) => setDraft({ ...draft, message: event.target.value })} placeholder="Enquiry details (optional)" aria-label="Enquiry details" />
          </div>
          <Button type="submit" disabled={busyId === 'new'} className="h-9 rounded-full bg-white px-4 text-sm font-medium text-black hover:bg-[#E5E5E5]">
            Add lead
          </Button>
        </form>
      )}

      <div role="tablist" aria-label="Lead status" className="flex gap-5 overflow-x-auto border-b border-[#242321]">
        {[
          { value: 'all', label: 'All' },
          ...statuses,
        ].map((status) => (
          <button
            key={status.value}
            type="button"
            role="tab"
            aria-selected={statusFilter === status.value}
            onClick={() => setStatusFilter(status.value)}
            className={`min-h-11 shrink-0 border-b-2 px-1 text-sm ${
              statusFilter === status.value
                ? 'border-white text-white'
                : 'border-transparent text-[#B4B4B4] hover:text-white'
            }`}
          >
            {status.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search customers, phones, or vehicles"
          aria-label="Search leads"
          className="h-9 min-w-[220px] flex-1 border-[#444] bg-[#111] text-white placeholder:text-[#949494] sm:max-w-sm"
        />
        <label className="flex min-h-11 items-center gap-2 px-2 text-sm text-[#B4B4B4]">
          <input type="checkbox" checked={includeArchived} onChange={(event) => setIncludeArchived(event.target.checked)} />
          Include archived
        </label>
      </div>

      {loading && leads.length === 0 ? (
        <p className="py-12 text-center text-sm text-[#B4B4B4]">Loading enquiries…</p>
      ) : loadError && leads.length === 0 ? (
        <div className="rounded-lg border border-[#2B2B2B] px-4 py-8 text-center">
          <p className="text-sm text-[#B4B4B4]">Could not load customer enquiries.</p>
          <button type="button" onClick={() => void load()} className="mt-2 min-h-11 text-sm text-white underline">
            Retry
          </button>
        </div>
      ) : visibleLeads.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-[#B4B4B4]">
          {leads.length === 0 ? 'No enquiries have been received yet.' : 'No leads match these filters.'}
        </p>
      ) : (
        <div className="space-y-0">
          {visibleLeads.map((lead) => {
            const whatsappNumber = getWhatsAppPhone(lead.phone);
            return (
              <article key={lead.id} className="space-y-3 border-b border-[#242321] py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-medium text-white">{lead.name}</h2>
                      {lead.possibleDuplicate && (
                        <span className="rounded border border-amber-700/60 px-2 py-0.5 text-xs text-amber-300">
                          Possible duplicate
                        </span>
                      )}
                      {lead.archivedAt && <span className="text-xs text-[#949494]">Archived</span>}
                    </div>
                    <p className="mt-1 text-sm text-[#B4B4B4]">
                      {lead.carName || 'Vehicle not specified'} · {lead.source.replaceAll('_', ' ')} · Received {formatDate(lead.createdAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <a className="inline-flex min-h-11 items-center gap-1.5 text-white hover:underline" href={callHref(lead.phone)}>
                        <Phone aria-hidden="true" className="h-4 w-4" /> {lead.phone}
                      </a>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void logContact(lead.id, 'phone')}
                        className="min-h-11 text-[#B4B4B4] hover:text-white disabled:opacity-50"
                      >
                        Record phone contact
                      </button>
                      {whatsappNumber && (
                        <>
                          <a
                            className="inline-flex min-h-11 items-center gap-1.5 text-[#B4B4B4] hover:text-white"
                            href={`https://wa.me/${whatsappNumber}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <MessageCircle aria-hidden="true" className="h-4 w-4" /> Open WhatsApp
                          </a>
                          <button
                            type="button"
                            disabled={Boolean(busyId)}
                            onClick={() => void logContact(lead.id, 'whatsapp')}
                            className="min-h-11 text-[#B4B4B4] hover:text-white disabled:opacity-50"
                          >
                            Record WhatsApp contact
                          </button>
                        </>
                      )}
                      {lead.email && <a className="min-h-11 content-center text-[#B4B4B4] hover:text-white" href={`mailto:${encodeURIComponent(lead.email)}`}>{lead.email}</a>}
                    </div>
                    {lead.message && <p className="mt-2 whitespace-pre-wrap text-sm leading-5 text-[#D0D0D0]">{lead.message}</p>}
                    {lead.preferredDate && <p className="mt-1 text-sm text-[#B4B4B4]">Requested date: {lead.preferredDate}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor={`status-${lead.id}`}>Lead status</label>
                    <select
                      id={`status-${lead.id}`}
                      value={lead.status}
                      disabled={Boolean(busyId)}
                      onChange={(event) => void updateLeadField(lead.id, { status: event.target.value as LeadStatus })}
                      className="h-9 rounded-md border border-[#444] bg-[#111] px-2 text-sm text-white"
                    >
                      {!statuses.some((status) => status.value === lead.status) && (
                        <option value={lead.status}>{statusLabel(lead.status)}</option>
                      )}
                      {statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
                    </select>
                    <label className="sr-only" htmlFor={`assignee-${lead.id}`}>Assigned salesperson</label>
                    <select
                      id={`assignee-${lead.id}`}
                      value={lead.assignedAdminId ?? ''}
                      disabled={Boolean(busyId)}
                      onChange={(event) => void updateLeadField(lead.id, { assignedAdminId: event.target.value || null })}
                      className="h-9 max-w-40 rounded-md border border-[#444] bg-[#111] px-2 text-sm text-white"
                    >
                      <option value="">Unassigned</option>
                      {admins.map((person) => <option key={person.id} value={person.id}>{person.username}</option>)}
                    </select>
                  </div>
                </div>

                {lead.followUps.length > 0 && (
                  <section aria-label="Follow-ups" className="border-t border-[#242424] pt-3">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-white">
                      <CalendarClock aria-hidden="true" className="h-4 w-4 text-[#B4B4B4]" />
                      Follow-ups
                    </h3>
                    <ul className="space-y-2">
                      {lead.followUps.map((followUp) => {
                        const overdue = followUp.status === 'pending' && followUp.dueAt !== null && new Date(followUp.dueAt) < new Date();
                        return (
                          <li key={followUp.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className={overdue ? 'text-amber-300' : 'text-[#B4B4B4]'}>
                              {overdue && <Clock3 aria-hidden="true" className="mr-1 inline h-3.5 w-3.5" />}
                              {formatDate(followUp.dueAt)} · {followUp.note} · {followUp.status}
                              {overdue ? ' · Overdue' : ''}
                            </span>
                            {followUp.status === 'pending' && (
                              <span className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={Boolean(busyId)}
                                  onClick={() => void changeFollowUpStatus(lead.id, followUp.id, 'completed')}
                                  className="inline-flex min-h-11 items-center gap-1 text-white hover:underline disabled:opacity-50"
                                >
                                  <Check aria-hidden="true" className="h-4 w-4" /> Complete
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(busyId)}
                                  onClick={() => void changeFollowUpStatus(lead.id, followUp.id, 'cancelled')}
                                  className="inline-flex min-h-11 items-center gap-1 text-[#B4B4B4] hover:text-white disabled:opacity-50"
                                >
                                  <X aria-hidden="true" className="h-4 w-4" /> Cancel
                                </button>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

                {lead.activities.length > 0 && (
                  <section aria-label="Interaction history" className="border-t border-[#242424] pt-3">
                    <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-white">
                      <UserRound aria-hidden="true" className="h-4 w-4 text-[#B4B4B4]" />
                      Recent history
                    </h3>
                    <ul className="space-y-1">
                      {lead.activities.map((activity) => (
                        <li key={activity.id} className="text-sm leading-5 text-[#B4B4B4]">
                          {activity.detail} · {activity.actor?.username ?? 'System'} · {formatDate(activity.createdAt)}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#242424] pt-2">
                  {!lead.archivedAt ? (
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => void updateLeadField(lead.id, { archived: true })}
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#B4B4B4] hover:text-white disabled:opacity-50"
                    >
                      <Archive aria-hidden="true" className="h-4 w-4" /> Archive
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => {
                        setBusyId(lead.id);
                        void restoreLead(lead.id)
                          .then(async () => { await load(); toast.success('Lead restored'); })
                          .catch(() => toast.error('Could not restore lead'))
                          .finally(() => setBusyId(null));
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#B4B4B4] hover:text-white disabled:opacity-50"
                    >
                      <RotateCcw aria-hidden="true" className="h-4 w-4" /> Restore
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => {
                      setFollowUpLeadId(followUpLeadId === lead.id ? null : lead.id);
                      setFollowUpAssignee(lead.assignedAdminId ?? '');
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#B4B4B4] hover:text-white disabled:opacity-50"
                  >
                    <CalendarClock aria-hidden="true" className="h-4 w-4" /> Schedule follow-up
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => setNoteLeadId(noteLeadId === lead.id ? null : lead.id)}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm text-[#B4B4B4] hover:text-white disabled:opacity-50"
                  >
                    Add internal note
                  </button>
                </div>

                {followUpLeadId === lead.id && (
                  <form onSubmit={submitFollowUp} className="grid gap-2 border-t border-[#242424] pt-3 sm:grid-cols-[1fr_200px_180px_auto]">
                    <Input required maxLength={2000} value={followUpNote} onChange={(event) => setFollowUpNote(event.target.value)} placeholder="Follow-up details" aria-label="Follow-up details" className="border-[#444] bg-[#111] text-white" />
                    <Input type="datetime-local" value={followUpDueAt} onChange={(event) => setFollowUpDueAt(event.target.value)} aria-label="Follow-up date and time" className="border-[#444] bg-[#111] text-white" />
                    <select
                      value={followUpAssignee}
                      onChange={(event) => setFollowUpAssignee(event.target.value)}
                      aria-label="Follow-up assignee"
                      className="h-10 rounded-md border border-[#444] bg-[#111] px-2 text-sm text-white"
                    >
                      <option value="">Assign to me</option>
                      {admins.map((person) => <option key={person.id} value={person.id}>{person.username}</option>)}
                    </select>
                    <Button type="submit" disabled={Boolean(busyId)} className="h-10 bg-white text-black hover:bg-[#E5E5E5]">Save follow-up</Button>
                  </form>
                )}

                {noteLeadId === lead.id && (
                  <form onSubmit={submitNote} className="flex flex-col gap-2 border-t border-[#242424] pt-3 sm:flex-row">
                    <Input required maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Internal note" aria-label="Internal note" className="border-[#444] bg-[#111] text-white" />
                    <Button type="submit" disabled={Boolean(busyId)} className="h-10 bg-white text-black hover:bg-[#E5E5E5]">Save note</Button>
                  </form>
                )}
              </article>
            );
          })}
          {leads.length < count && (
            <div className="flex items-center justify-between gap-3 py-4">
              <p className="text-sm text-[#B4B4B4]">Showing {leads.length} of {count} leads</p>
              <Button
                type="button"
                variant="outline"
                disabled={loadingMore}
                onClick={() => void loadMore()}
                className="h-9 border-[#444] text-white hover:bg-[#222]"
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
