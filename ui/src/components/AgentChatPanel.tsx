import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, MessageSquareText, Send } from "lucide-react";
import { agentsApi, type AgentChatMessage } from "../api/agents";
import { companySkillsApi } from "../api/companySkills";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";

function readSkillAutocompleteQuery(body: string, caret: number) {
  const prefix = body.slice(0, caret);
  const match = prefix.match(/(?:^|\s)@([a-z0-9-]*)$/i);
  return match ? match[1] ?? "" : null;
}

function applySkillAutocomplete(body: string, caret: number, slug: string) {
  const prefix = body.slice(0, caret);
  const suffix = body.slice(caret);
  const nextPrefix = prefix.replace(/(?:^|\s)@[a-z0-9-]*$/i, (token) => token.replace(/@[a-z0-9-]*$/i, `@${slug} `));
  const nextBody = `${nextPrefix}${suffix}`;
  return {
    body: nextBody,
    caret: nextPrefix.length,
  };
}

export function AgentChatPanel({ agentId, companyId }: { agentId: string; companyId?: string }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState("");
  const [skillIndex, setSkillIndex] = useState(0);
  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const queryKey = useMemo(() => ["agent-chat", companyId ?? null, agentId], [agentId, companyId]);

  const chat = useQuery({
    queryKey,
    queryFn: () => agentsApi.chat(agentId, companyId),
    refetchInterval: (query) => query.state.data?.pendingRun ? 1000 : 3000,
  });

  const skills = useQuery({
    queryKey: companyId ? ["company-skills", companyId, "chat-autocomplete"] : ["company-skills", "__disabled__", "chat-autocomplete"] as const,
    queryFn: () => companySkillsApi.list(companyId!),
    enabled: Boolean(companyId),
    staleTime: 60_000,
  });

  const sendMessage = useMutation({
    mutationFn: (input: { body: string; issueId?: string | null }) => agentsApi.sendChatMessage(agentId, input, companyId),
    onSuccess: async () => {
      setBody("");
      await queryClient.invalidateQueries({ queryKey });
      if (companyId) {
        await queryClient.invalidateQueries({ queryKey: ["agents", companyId, "chat-feedback"] });
      }
    },
  });

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.data?.messages.length, chat.data?.pendingRun?.id]);

  const pending = Boolean(chat.data?.pendingRun) || sendMessage.isPending;
  const messages = chat.data?.messages ?? [];
  const lastQuestion = [...messages].reverse().find((message) => message.kind === "question" && message.role === "assistant") ?? null;
  const selectionStart = textareaRef.current?.selectionStart ?? body.length;
  const skillQuery = readSkillAutocompleteQuery(body, selectionStart);
  const skillSuggestions = useMemo(() => {
    const all = skills.data ?? [];
    if (skillQuery === null) return [];
    const query = skillQuery.trim().toLowerCase();
    return all
      .filter((skill) => {
        const haystack = [skill.slug, skill.name, skill.key].filter(Boolean).join(" ").toLowerCase();
        return query.length === 0 || haystack.includes(query);
      })
      .slice(0, 8);
  }, [skills.data, skillQuery]);
  const showSkillSuggestions = skillSuggestions.length > 0 && !pending;

  useEffect(() => {
    setSkillIndex(0);
  }, [skillQuery]);

  const acceptSkillSuggestion = (slug: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const applied = applySkillAutocomplete(body, textarea.selectionStart ?? body.length, slug);
    setBody(applied.body);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(applied.caret, applied.caret);
    });
  };

  const submit = async (nextBody = body) => {
    const trimmed = nextBody.trim();
    if (!trimmed || pending) return;
    await sendMessage.mutateAsync({ body: trimmed });
  };

  return (
    <div className="space-y-4">
      <div className="flex max-h-[calc(100dvh-260px)] flex-col rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="text-sm font-medium">Direct chat</div>
          {chat.data?.pendingRun ? (
            <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Replying…
            </div>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {chat.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading chat…
            </div>
          ) : null}

          {!chat.isLoading && messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-sm text-muted-foreground">
              <MessageSquareText className="h-5 w-5" />
              Start the conversation. The agent can ask you questions here.
            </div>
          ) : null}

          {messages.map((message) => (
            <ChatBubble key={message.id} message={message} onChoice={submit} disabled={pending} />
          ))}

          {chat.data?.pendingRun ? (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                Thinking…
              </div>
            </div>
          ) : null}
          <div ref={endRef} />
        </div>

        {lastQuestion?.questionJson?.choices?.length ? (
          <div className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
            {lastQuestion.questionJson.choices.map((choice) => (
              <Button
                key={choice.key}
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => submit(choice.label)}
                title={choice.description}
              >
                {choice.label}
              </Button>
            ))}
          </div>
        ) : null}

        <form
          className="border-t border-border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (showSkillSuggestions) {
                    if (event.key === "ArrowDown") {
                      event.preventDefault();
                      setSkillIndex((current) => (current + 1) % skillSuggestions.length);
                      return;
                    }
                    if (event.key === "ArrowUp") {
                      event.preventDefault();
                      setSkillIndex((current) => (current - 1 + skillSuggestions.length) % skillSuggestions.length);
                      return;
                    }
                    if ((event.key === "Tab") && skillSuggestions[skillIndex]) {
                      event.preventDefault();
                      acceptSkillSuggestion(skillSuggestions[skillIndex]!.slug);
                    }
                    if (event.key === "Enter" && skillSuggestions[skillIndex]) {
                      event.preventDefault();
                      acceptSkillSuggestion(skillSuggestions[skillIndex]!.slug);
                      return;
                    }
                  }
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder={pending ? "Wait for the current reply…" : "Message the agent…"}
                disabled={pending}
                rows={3}
                className="min-h-[88px] w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
              {showSkillSuggestions ? (
                <div className="absolute inset-x-0 bottom-[calc(100%+0.5rem)] z-20 rounded-md border border-border bg-popover p-1 shadow-md">
                  <div className="px-2 py-1 text-[11px] text-muted-foreground">Skills</div>
                  {skillSuggestions.map((skill, index) => (
                    <button
                      key={skill.id}
                      type="button"
                      className={cn(
                        "flex w-full items-start justify-between gap-3 rounded-sm px-2 py-2 text-left text-sm hover:bg-accent",
                        index === skillIndex && "bg-accent",
                      )}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => acceptSkillSuggestion(skill.slug)}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">@{skill.slug}</span>
                        <span className="block truncate text-xs text-muted-foreground">{skill.name}</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <Button type="submit" disabled={pending || body.trim().length === 0} className="self-end">
              <Send className="mr-2 h-4 w-4" />
              Send
            </Button>
          </div>
          {sendMessage.error ? (
            <p className="mt-2 text-sm text-destructive">
              {sendMessage.error instanceof Error ? sendMessage.error.message : "Failed to send message"}
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}

function ChatBubble(
  { message, onChoice, disabled }:
  { message: AgentChatMessage; onChoice: (body: string) => Promise<void>; disabled: boolean },
) {
  const isUser = message.role === "user";
  const isSystem = message.role === "system";
  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap",
          isUser && "rounded-br-md bg-primary text-primary-foreground",
          !isUser && !isSystem && "rounded-bl-md border border-border bg-muted",
          isSystem && "rounded-bl-md border border-destructive/30 bg-destructive/10 text-destructive",
        )}
      >
        <div>{message.body}</div>
        {message.kind === "question" && !isUser && message.questionJson?.choices?.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {message.questionJson.choices.map((choice) => (
              <button
                key={choice.key}
                type="button"
                disabled={disabled}
                onClick={() => void onChoice(choice.label)}
                className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-foreground hover:bg-accent disabled:opacity-50"
                title={choice.description}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-2 text-[11px] opacity-70">{new Date(message.createdAt).toLocaleString()}</div>
      </div>
    </div>
  );
}
