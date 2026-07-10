import { pgTable, uuid, text, timestamp, jsonb, index, uniqueIndex } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { agents } from "./agents.js";
import { issues } from "./issues.js";
import { heartbeatRuns } from "./heartbeat_runs.js";

export const agentChatMessages = pgTable(
  "agent_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id),
    agentId: uuid("agent_id").notNull().references(() => agents.id),
    issueId: uuid("issue_id").references(() => issues.id),
    runId: uuid("run_id").references(() => heartbeatRuns.id),
    role: text("role").notNull(),
    kind: text("kind").notNull().default("message"),
    body: text("body").notNull(),
    questionJson: jsonb("question_json").$type<Record<string, unknown> | null>(),
    createdByActorType: text("created_by_actor_type"),
    createdByActorId: text("created_by_actor_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    companyAgentCreatedIdx: index("agent_chat_messages_company_agent_created_idx").on(
      table.companyId,
      table.agentId,
      table.createdAt,
    ),
    companyIssueCreatedIdx: index("agent_chat_messages_company_issue_created_idx").on(
      table.companyId,
      table.issueId,
      table.createdAt,
    ),
    runUniqueIdx: uniqueIndex("agent_chat_messages_run_unique_idx").on(table.runId),
  }),
);
