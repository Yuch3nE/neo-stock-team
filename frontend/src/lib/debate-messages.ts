import type { SSEEvent } from "@/types/api";
import type { DebateMessage } from "@/lib/workflow-collaboration";

export interface DebateExtraction {
  messages: DebateMessage[];
  /** 完整辩论记录（来自 department.completed final_result），用于旧数据 fallback */
  fullTranscript: string | null;
  /** 消息内容是否来自完整数据源（streaming_delta 或 output 全文字段） */
  hasFullContent: boolean;
}

/**
 * 从 SSE 事件数组中提取指定部门的辩论消息。
 * 用于历史运行详情页，从回放事件中重建辩论时间线。
 */
export function extractDebateMessages(
  events: SSEEvent[],
  departmentId: string
): DebateExtraction {
  const messages: DebateMessage[] = [];
  let currentRound = 1;
  let fullTranscript: string | null = null;
  let hasFullContent = false;
  // agent_id → role mapping (bull/bear), tracked from member_start events
  const agentRoleMap = new Map<string, "bull" | "bear">();
  // agent_id → agent_name
  const agentNameMap = new Map<string, string>();
  // Track active agent for streaming
  let activeAgentId: string | null = null;

  for (const event of events) {
    const { event_type, data } = event;
    const evtDeptId = data.department_id as string | undefined;
    if (evtDeptId && evtDeptId !== departmentId) continue;

    if (event_type === "debate.round_start") {
      currentRound = typeof data.round === "number" ? data.round : currentRound;
      continue;
    }

    if (event_type === "department.member_start") {
      const agentId = data.agent_id as string | undefined;
      const agentName = (data.agent_name as string) || agentId || "未知";
      if (agentId) {
        agentNameMap.set(agentId, agentName);
        activeAgentId = agentId;
      }
      // Determine role: first member in a round is bull, second is bear
      const roundMsgs = messages.filter((m) => m.round === currentRound && !m.isVerdict && m.role !== "judge");
      const role: "bull" | "bear" = roundMsgs.length === 0 ? "bull" : "bear";
      if (agentId) agentRoleMap.set(agentId, role);

      messages.push({
        round: currentRound,
        role,
        agentName,
        content: "",
        isVerdict: false,
        isStreaming: true,
      });
      continue;
    }

    if (event_type === "agent.streaming_delta") {
      // Append to the last message that is streaming
      const lastMsg = messages.findLast((m) => m.isStreaming);
      if (lastMsg) {
        lastMsg.content += (data.delta as string) ?? "";
        hasFullContent = true;
      }
      continue;
    }

    if (event_type === "department.member_completed") {
      const agentId = data.agent_id as string | undefined;
      const role = agentId ? agentRoleMap.get(agentId) : undefined;
      const msg = role
        ? messages.findLast((m) => m.role === role && m.round === currentRound && !m.isVerdict)
        : messages.findLast((m) => m.isStreaming);
      if (msg) {
        msg.isStreaming = false;
        // Prefer full output over preview
        if (!msg.content) {
          const full = typeof data.output === "string" ? data.output : null;
          const preview = typeof data.output_preview === "string" ? data.output_preview : null;
          if (full) hasFullContent = true;
          msg.content = full || preview || "";
        }
      }
      if (agentId === activeAgentId) activeAgentId = null;
      continue;
    }

    if (event_type === "agent.completed") {
      const agentId = data.agent_id as string | undefined;
      const role = agentId ? agentRoleMap.get(agentId) : undefined;
      if (role) {
        const msg = messages.findLast((m) => m.role === role && m.round === currentRound && !m.isVerdict);
        if (msg) {
          msg.isStreaming = false;
          // Use full output if available and content is empty
          if (!msg.content && typeof data.output === "string") {
            msg.content = data.output;
          }
        }
      }
      continue;
    }

    if (event_type === "debate.judge_evaluation") {
      const judgeName = agentNameMap.get(data.judge_id as string) || "裁判";
      const full = typeof data.evaluation === "string" ? data.evaluation : null;
      const preview = typeof data.evaluation_preview === "string" ? data.evaluation_preview : null;
      messages.push({
        round: currentRound,
        role: "judge",
        agentName: judgeName,
        content: full || preview || "",
        isVerdict: false,
        isStreaming: false,
      });
      continue;
    }

    if (event_type === "debate.judge_verdict") {
      const judgeName = agentNameMap.get(data.judge_id as string) || "裁判";
      const full = typeof data.verdict === "string" ? data.verdict : null;
      const preview = typeof data.verdict_preview === "string" ? data.verdict_preview : null;
      messages.push({
        round: -1,
        role: "judge",
        agentName: judgeName,
        content: full || preview || "",
        isVerdict: true,
        isStreaming: false,
      });
      continue;
    }

    // Extract full transcript from department.completed
    if (event_type === "department.completed") {
      const full = typeof data.final_result === "string" ? data.final_result : null;
      if (full) {
        fullTranscript = full;
      }
      continue;
    }
  }

  return { messages, fullTranscript, hasFullContent };
}
