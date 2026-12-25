import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { z } from "zod";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { countryName } from "@/lib/leads/countries";
import { hasWorkspace } from "@/lib/leads/records";
import { checkOf, isWeak, scoreText } from "@/lib/messages/check";
import { footerPreview } from "@/lib/messages/footer";
import {
  countWork, findForCompany, getConversation, getMessage, getOpenAnswer, getReply, isStopped, listMessages, listReplies,
  mayWriteFirst, reasonsFor, whatsAppFor, type Desk, type MessageRow, type ReplyRow, type Turn,
} from "@/lib/messages/load";
import { labelName, stepName } from "@/lib/messages/words";
import { requireWorkspace } from "@/lib/workspace";
import { MessageEditor } from "./message-editor";
import { ReplyActions, WriteButton } from "./reply-actions";
import { StopButton } from "./stop-button";

export const metadata: Metadata = { title: "Messages" };

const description = "AI writes the first version. You change anything you like, then approve.";
const perPage = 50;
const asId = (value: unknown) => z.uuid().safeParse(value).data ?? null;
const messageHref = (id: string) => `/messages?message=${id}`;
const replyHref = (id: string) => `/messages?tab=replies&reply=${id}`;

const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Karachi" });
const showTime = (value: string) => time.format(new Date(value));

const groupNames = {
  needs_check: "Not sure if sent",
  failed: "Not sent",
  draft: "To check",
  approved: "Approved, not sent yet",
  sending: "Approved, not sent yet",
} as const;

const modeText = {
  off: "Sending is off. Approved messages stay here.",
  test: "Test mode. Emails go to your test inbox, never to a buyer.",
  live: "Sending is on. Approved messages go to buyers.",
};

function Chip({ children, act }: { children: ReactNode; act?: boolean }) {
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-label font-semibold ${act ? "bg-status-replied" : "bg-chip"}`}>{children}</span>
  );
}

function ListLink({ href, selected, children }: { href: string; selected: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={selected ? "true" : undefined}
      className={`block rounded-button px-4 py-3 wrap-anywhere ${selected ? "bg-page lg:bg-brand-soft" : "hover:bg-page"}`}
    >
      {children}
    </Link>
  );
}

function MessageList({ messages, selected }: { messages: MessageRow[]; selected: string | null }) {
  const names = [...new Set(messages.map(({ status }) => groupNames[status as keyof typeof groupNames]))];
  return names.map((name) => (
    <div key={name}>
      {(names.length > 1 || name !== groupNames.draft) && <h2 className="px-4 pt-3 pb-1 text-label font-semibold text-quiet">{name}</h2>}
      <ul className="space-y-1">
        {messages.filter(({ status }) => groupNames[status as keyof typeof groupNames] === name).map((message) => (
          <li key={message.id}>
            <ListLink href={messageHref(message.id)} selected={message.id === selected}>
              <span className="block text-row font-semibold">{message.contact.company.name}</span>
              <span className="block text-quiet">
                {[stepName(message.kind, message.step), message.contact.company.country && countryName(message.contact.company.country)].filter(Boolean).join(", ")}
              </span>
              <ListScore message={message} />
            </ListLink>
          </li>
        ))}
      </ul>
    </div>
  ));
}

function ListScore({ message }: { message: MessageRow }) {
  const check = checkOf(message);
  if (check?.state !== "done") return null;
  return <span className="mt-1.5 block"><Chip act={isWeak(check.score)}>{scoreText(check.score)}</Chip></span>;
}

function ReplyList({ replies, selected }: { replies: ReplyRow[]; selected: string | null }) {
  return (
    <ul className="space-y-1">
      {replies.map(({ id, label, summary, handled_at, received_at, contact }) => (
        <li key={id}>
          <ListLink href={replyHref(id)} selected={id === selected}>
            <span className="block text-row font-semibold">{contact.company.name}</span>
            <span className="my-1.5 flex flex-wrap items-center gap-2">
              <Chip act={!handled_at && label !== "auto_reply" && label !== "stop"}>{labelName(label)}</Chip>
              {handled_at && <span className="text-label font-semibold text-quiet">Handled</span>}
            </span>
            {summary && <span className="block">{summary}</span>}
            <span className="block text-note text-quiet">{showTime(received_at)}</span>
          </ListLink>
        </li>
      ))}
    </ul>
  );
}

function BuyerHeading({ contact, line, from }: { contact: MessageRow["contact"]; line: string; from?: boolean }) {
  const { company, full_name, email } = contact;
  const address = email ?? "no email address yet";
  return (
    <header>
      <h2 className="text-heading font-bold">
        <Link href={`/leads/${company.id}`} className="-my-2.5 inline-block py-2.5 text-brand hover:text-brand-dark">{company.name}</Link>
      </h2>
      <p className="text-quiet">{from ? "From" : "To"} {full_name ? `${full_name}, ${address}` : address}</p>
      <p className="mt-1 font-semibold">{line}</p>
    </header>
  );
}

const countryText = (country: string | null) => (country ? countryName(country) : "Country not known");

async function Editor({ desk, message, label, href, next }: { desk: Desk; message: MessageRow; label: string; href: string; next: string | null }) {
  const waits = message.status === "draft" || message.status === "approved";
  const { id, subject, body, text_hash, status, error, sent_at } = message;
  return (
    <MessageEditor
      key={id}
      message={{ id, subject, body, hash: text_hash, status, error, sentText: sent_at ? `Sent on ${showTime(sent_at)}, Pakistan time.` : "Sent." }}
      label={label}
      href={href}
      footer={footerPreview(desk.workspace.sender_name, desk.workspace.postal_address)}
      check={checkOf(message)}
      reasons={waits ? await reasonsFor(desk, message, new Date()) : []}
      next={next}
    />
  );
}

async function MessageDetail({ desk, message, next }: { desk: Desk; message: MessageRow; next: string | null }) {
  const { contact, kind, step } = message;
  const { fit_reason, country } = contact.company;
  return (
    <>
      <BuyerHeading contact={contact} line={`${stepName(kind, step)}. ${countryText(country)}.`} />
      {fit_reason && kind === "outreach" && (
        <p className="rounded-button bg-page px-4.5 py-3.5"><strong className="font-semibold">Why this buyer:</strong> {fit_reason}</p>
      )}
      <Editor desk={desk} message={message} label="Your message" href={messageHref(message.id)} next={next} />
    </>
  );
}

function Conversation({ turns, buyer }: { turns: Turn[]; buyer: string }) {
  return (
    <section aria-labelledby="conversation" className="space-y-3">
      <h3 id="conversation" className="font-semibold">The conversation</h3>
      <ol className="space-y-3">
        {turns.map(({ id, from, text, subject, at }) => (
          <li key={id} className={`rounded-button px-4.5 py-4 ${from === "us" ? "bg-brand-soft lg:ml-8" : "bg-page lg:mr-8"}`}>
            <p className="text-label font-semibold text-quiet">{from === "us" ? "You" : buyer}, {showTime(at)}</p>
            {subject && <p className="mt-1 font-semibold">{subject}</p>}
            <p className="mt-1 whitespace-pre-wrap">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

async function ReplyDetail({ desk, reply }: { desk: Desk; reply: ReplyRow }) {
  const { contact, label, summary, handled_at } = reply;
  const [turns, answer, stopped] = await Promise.all([
    getConversation(desk, contact.id),
    getOpenAnswer(desk, contact.id),
    isStopped(desk, contact),
  ]);
  const whatsApp = whatsAppFor(contact, turns, stopped);
  const href = replyHref(reply.id);
  return (
    <>
      <BuyerHeading from contact={contact} line={`${labelName(label)}. ${countryText(contact.company.country)}.`} />
      {summary && <p className="rounded-button bg-page px-4.5 py-3.5"><strong className="font-semibold">In short:</strong> {summary}</p>}
      {stopped && (
        <p className="rounded-button bg-status-stopped px-4.5 py-3.5 font-semibold">Do not contact. We never write to this buyer again.</p>
      )}
      {label === "auto_reply" && <p>This is an automatic reply. The follow-ups go on as planned.</p>}
      <Conversation turns={turns} buyer={contact.full_name ?? contact.company.name} />
      {whatsApp && (
        <ButtonLink look="outline" href={whatsApp} target="_blank" rel="noopener noreferrer" prefetch={false}>Open WhatsApp</ButtonLink>
      )}
      <ReplyActions key={reply.id} id={reply.id} label={label} handled={handled_at !== null} href={href} />
      {!stopped && (answer || label !== "auto_reply") && (
        <section aria-labelledby="answer" className="space-y-4 border-t border-line pt-5">
          <h3 id="answer" className="text-heading-phone font-bold">Your answer</h3>
          {answer
            ? <Editor desk={desk} message={answer} label="Your answer" href={href} next={null} />
            : <WriteButton key={reply.id} label="Write an answer with AI" replyId={reply.id} href={href} />}
        </section>
      )}
    </>
  );
}

export default async function MessagesPage({ searchParams }: PageProps<"/messages">) {
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Messages" description={description} />
        <EmptyState title="No messages to check." action={<ButtonLink href="/leads">See your leads</ButtonLink>}>
          Messages for your leads will wait here. Nothing is sent until you approve it.
        </EmptyState>
      </>
    );
  }

  const desk = await requireWorkspace();
  const params = await searchParams;
  const companyId = asId(params.company);
  const lead = companyId ? await findForCompany(desk, companyId) : null;
  const inReplies = params.tab === "replies" || (params.tab === undefined && Boolean(lead?.replyId && !lead.messageId));
  const asked = Boolean(inReplies ? params.reply ?? params.company : params.message ?? params.company);
  const limit = Math.min(Math.max(perPage, Number(params.show) || 0), 500);

  const [counts, checks, received] = await Promise.all([
    countWork(desk),
    inReplies ? null : listMessages(desk, limit),
    inReplies ? listReplies(desk, limit) : null,
  ]);
  const wanted = inReplies ? asId(params.reply) ?? lead?.replyId : asId(params.message) ?? lead?.messageId;
  const id = wanted ?? (asked ? null : (inReplies ? received?.replies[0]?.id : checks?.messages[0]?.id)) ?? null;
  const [message, reply] = await Promise.all([
    id && !inReplies ? getMessage(desk, id) : null,
    id && inReplies ? getReply(desk, id) : null,
  ]);
  const canWrite = Boolean(lead?.company && !inReplies && !message) && (await mayWriteFirst(desk, lead!.company!.id));
  const nextDraft = checks?.messages.find((item) => item.status === "draft" && item.id !== id);
  const more = checks?.more ?? received?.more ?? 0;
  const isEmpty = (checks?.messages ?? received?.replies ?? []).length === 0;
  const back = inReplies ? "/messages?tab=replies" : "/messages";
  const { send_mode } = desk.workspace;

  return (
    <>
      <PageHeader title="Messages" description={description} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <p className="font-semibold">{modeText[send_mode]}</p>
        <StopButton on={send_mode !== "off"} />
      </div>
      <Tabs
        label="Which messages to show"
        items={[
          { href: "/messages", label: `To check: ${counts.toCheck}`, selected: !inReplies },
          { href: "/messages?tab=replies", label: `Replies: ${counts.replies}`, selected: inReplies },
        ]}
      />
      {isEmpty && !asked ? (
        inReplies ? (
          <EmptyState title="No replies yet." action={<ButtonLink href="/messages">See messages to check</ButtonLink>}>
            When a buyer writes back, the reply shows here with a short summary.
          </EmptyState>
        ) : (
          <EmptyState title="No messages to check." action={<ButtonLink href="/leads">See your leads</ButtonLink>}>
            Messages for your leads will wait here. Nothing is sent until you approve it.
          </EmptyState>
        )
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-6">
          <section
            aria-label="List"
            className={`rounded-panel-phone bg-white p-2.5 md:rounded-panel ${asked ? "hidden lg:block" : ""}`}
          >
            {isEmpty && <p className="px-4 py-3 text-quiet">Nothing is waiting here.</p>}
            {checks && <MessageList messages={checks.messages} selected={message?.id ?? null} />}
            {received && <ReplyList replies={received.replies} selected={reply?.id ?? null} />}
            {more > 0 && (
              <div className="px-4 pt-2 pb-1">
                <p className="text-note text-quiet">{more} more after these</p>
                {limit < 500 && (
                  <Link
                    href={`${back}${inReplies ? "&" : "?"}show=${limit + perPage}`}
                    className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark"
                  >
                    Show more
                  </Link>
                )}
              </div>
            )}
          </section>
          <section
            aria-label={inReplies ? "Reply" : "Message"}
            className={`space-y-4.5 rounded-panel-phone bg-white p-4.5 wrap-anywhere md:rounded-panel md:px-7 md:py-6.5 ${asked ? "" : "hidden lg:block"}`}
          >
            {asked && (
              <Link href={back} className="-mt-2 inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark lg:hidden">
                {inReplies ? "Back to all replies" : "Back to all messages"}
              </Link>
            )}
            {message && <MessageDetail desk={desk} message={message} next={nextDraft ? messageHref(nextDraft.id) : null} />}
            {reply && <ReplyDetail desk={desk} reply={reply} />}
            {!message && !reply && (
              <div>
                <h2 className="text-heading font-bold">
                  {lead?.company ? `No ${inReplies ? "reply from" : "message for"} ${lead.company.name} yet.` : `This ${inReplies ? "reply" : "message"} was not found.`}
                </h2>
                <p className="mt-1 mb-5 text-quiet">
                  {lead?.company ? (canWrite ? "AI can write the first one now. Nothing is sent until you approve it." : "It will show here when there is one.") : "It may have been removed. Pick another one from the list."}
                </p>
                {canWrite && lead?.company && <div className="mb-3"><WriteButton label="Write a first message" companyId={lead.company.id} /></div>}
                {lead?.company
                  ? <ButtonLink look={canWrite ? "outline" : "primary"} href={`/leads/${lead.company.id}`}>Open the lead</ButtonLink>
                  : <ButtonLink href={back}>{inReplies ? "See all replies" : "See all messages"}</ButtonLink>}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
