import type { AgentResponse, DepartmentResponse, SSEEvent, StepConfig, StepRunResponse } from "@/types/api";

export type CollaborationRoleKind = "agent" | "member" | "manager" | "judge";
export type CollaborationStatus = "pending" | "running" | "completed" | "failed";
export type CollaborationTeam = "bull" | "bear" | null;

export interface DebateMessage {
  round: number; // -1 = final verdict
  role: "bull" | "bear" | "judge";
  agentName: string;
  content: string;
  isVerdict: boolean;
  isStreaming: boolean;
}

export interface CollaborationRoleModel {
  key: string;
  kind: CollaborationRoleKind;
  team: CollaborationTeam;
  agentId: string | null;
  agentName: string;
  title: string;
  subtitle: string;
  status: CollaborationStatus;
  isStreaming: boolean;
  content: string;
  order: number;
}

export interface WorkflowCollaborationStepModel {
  stepId: string;
  title: string;
  subtitle: string;
  status: string;
  workMode: string;
  currentPhase: string | null;
  roles: CollaborationRoleModel[];
  debateMessages: DebateMessage[];
  debateTotalRounds: number | null;
  currentRoleKey: string | null;
  outputUpdatedAtSeq: number;
}

export interface WorkflowCollaborationEdgeModel {
  source: string;
  target: string;
}

export interface WorkflowCollaborationModel {
  steps: WorkflowCollaborationStepModel[];
  edges: WorkflowCollaborationEdgeModel[];
  collectorStepId: string | null;
}

interface RoleBlueprint {
  key: string;
  kind: CollaborationRoleKind;
  team: CollaborationTeam;
  agentId: string | null;
  agentName: string;
  title: string;
  subtitle: string;
  order: number;
}

interface BuildWorkflowCollaborationModelArgs {
  steps: StepConfig[];
  departments: DepartmentResponse[];
  agents: AgentResponse[];
  collectorId?: string | null;
  stepStatuses?: Record<string, string>;
  stepRuns?: StepRunResponse[];
  events?: SSEEvent[];
}

function toCollaborationStatus(status?: string): CollaborationStatus {
  if (status === "running") {
    return "running";
  }
  if (status === "completed") {
    return "completed";
  }
  if (status === "failed") {
    return "failed";
  }
  return "pending";
}

function buildRoleBlueprints(step: StepConfig, department: DepartmentResponse | undefined, agentMap: Map<string, AgentResponse>): RoleBlueprint[] {
  if (step.agent) {
    const agent = agentMap.get(step.agent);
    return [
      {
        key: `agent:${step.agent}`,
        kind: "agent",
        team: null,
        agentId: step.agent,
        agentName: agent?.name ?? step.agent,
        title: agent?.name ?? step.agent,
        subtitle: "单 Agent 执行",
        order: 0,
      },
    ];
  }

  if (!department) {
    return [
      {
        key: `step:${step.id}:unassigned`,
        kind: "agent",
        team: null,
        agentId: null,
        agentName: "未配置",
        title: "待配置",
        subtitle: "尚未绑定 Department",
        order: 0,
      },
    ];
  }

  const blueprints: RoleBlueprint[] = [];
  const getAgentName = (agentId: string) => agentMap.get(agentId)?.name ?? agentId;

  if (department.work_mode === "debate") {
    const bullId = department.member_agent_ids[0];
    const bearId = department.member_agent_ids[1];

    if (bullId) {
      blueprints.push({
        key: `member:${bullId}`,
        kind: "member",
        team: "bull",
        agentId: bullId,
        agentName: getAgentName(bullId),
        title: getAgentName(bullId),
        subtitle: "正方观点",
        order: 0,
      });
    }

    if (bearId) {
      blueprints.push({
        key: `member:${bearId}`,
        kind: "member",
        team: "bear",
        agentId: bearId,
        agentName: getAgentName(bearId),
        title: getAgentName(bearId),
        subtitle: "反方观点",
        order: 1,
      });
    }

    if (department.judge_agent_id) {
      blueprints.push({
        key: `judge:${department.judge_agent_id}`,
        kind: "judge",
        team: null,
        agentId: department.judge_agent_id,
        agentName: getAgentName(department.judge_agent_id),
        title: getAgentName(department.judge_agent_id),
        subtitle: "裁判评估",
        order: 2,
      });
    }

    if (department.manager_agent_id) {
      blueprints.push({
        key: `manager:${department.manager_agent_id}`,
        kind: "manager",
        team: null,
        agentId: department.manager_agent_id,
        agentName: getAgentName(department.manager_agent_id),
        title: getAgentName(department.manager_agent_id),
        subtitle: "收口结论",
        order: 3,
      });
    }

    return blueprints;
  }

  for (const [index, memberId] of department.member_agent_ids.entries()) {
    blueprints.push({
      key: `member:${memberId}`,
      kind: "member",
      team: null,
      agentId: memberId,
      agentName: getAgentName(memberId),
      title: getAgentName(memberId),
      subtitle: `成员 ${index + 1}`,
      order: index,
    });
  }

  if (department.manager_agent_id) {
    blueprints.push({
      key: `manager:${department.manager_agent_id}`,
      kind: "manager",
      team: null,
      agentId: department.manager_agent_id,
      agentName: getAgentName(department.manager_agent_id),
      title: getAgentName(department.manager_agent_id),
      subtitle: "经理收口",
      order: department.member_agent_ids.length,
    });
  }

  if (department.judge_agent_id) {
    blueprints.push({
      key: `judge:${department.judge_agent_id}`,
      kind: "judge",
      team: null,
      agentId: department.judge_agent_id,
      agentName: getAgentName(department.judge_agent_id),
      title: getAgentName(department.judge_agent_id),
      subtitle: "裁判评估",
      order: blueprints.length,
    });
  }

  return blueprints;
}

function appendRoleContent(role: CollaborationRoleModel, nextText: string) {
  if (!nextText) {
    return;
  }
  role.content = `${role.content}${nextText}`;
}

function resolveFallbackRoleKey(step: WorkflowCollaborationStepModel) {
  if (step.roles.length === 1) {
    return step.roles[0].key;
  }

  if (step.workMode === "debate") {
    return step.roles.find((role) => role.kind === "judge")?.key ?? step.roles[0]?.key ?? null;
  }

  return step.roles[0]?.key ?? null;
}

function ensureActiveRole(step: WorkflowCollaborationStepModel | undefined, activeRoleKeys: Map<string, string | null>) {
  if (!step) {
    return null;
  }

  const current = activeRoleKeys.get(step.stepId);
  if (current) {
    return current;
  }

  const fallback = resolveFallbackRoleKey(step);
  if (!fallback) {
    return null;
  }

  activeRoleKeys.set(step.stepId, fallback);
  step.currentRoleKey = fallback;
  return fallback;
}

function markRoleStatus(step: WorkflowCollaborationStepModel, roleKey: string, status: CollaborationStatus) {
  const role = step.roles.find((item) => item.key === roleKey);
  if (!role) {
    return;
  }
  role.status = status;
  role.isStreaming = status === "running";
}

function fillRoleContentFromPreview(role: CollaborationRoleModel | undefined, preview: unknown) {
  if (!role || role.content || typeof preview !== "string" || !preview) {
    return;
  }
  role.content = preview;
}

function createStepModel(
  step: StepConfig,
  department: DepartmentResponse | undefined,
  stepRun: StepRunResponse | undefined,
  status: string | undefined,
  agentMap: Map<string, AgentResponse>
): WorkflowCollaborationStepModel {
  const title = department?.name ?? (step.agent ? (agentMap.get(step.agent)?.name ?? step.agent) : "未分配部门");
  const subtitle = department?.objective?.trim() || (department ? "多角色协作执行" : step.agent ? "单 Agent 直连执行" : "等待节点配置");
  const workMode = department?.work_mode ?? (step.agent ? "single" : "unassigned");
  const roleBlueprints = buildRoleBlueprints(step, department, agentMap);

  return {
    stepId: step.id,
    title,
    subtitle,
    status: status ?? stepRun?.status ?? "pending",
    workMode,
    currentPhase: stepRun?.current_phase ?? null,
    roles: roleBlueprints.map((role) => ({
      ...role,
      status: "pending",
      isStreaming: false,
      content: "",
    })),
    debateMessages: [],
    debateTotalRounds: department?.debate_rounds ?? null,
    currentRoleKey: null,
    outputUpdatedAtSeq: 0,
  };
}

function applyEventsToSteps(stepModels: Map<string, WorkflowCollaborationStepModel>, departmentToStepId: Map<string, string>, events: SSEEvent[]) {
  const activeRoleKeys = new Map<string, string | null>();
  const debateRound = new Map<string, number>(); // stepId → current round

  function upsertDebateMessage(step: WorkflowCollaborationStepModel, round: number, role: DebateMessage["role"], agentName: string, isVerdict: boolean) {
    const existing = step.debateMessages.find((m) => m.round === round && m.role === role);
    if (existing) return existing;
    const msg: DebateMessage = { round, role, agentName, content: "", isVerdict, isStreaming: false };
    step.debateMessages.push(msg);
    return msg;
  }

  function getActiveDebateMessage(step: WorkflowCollaborationStepModel) {
    const activeKey = activeRoleKeys.get(step.stepId);
    if (!activeKey) return null;
    const role = step.roles.find((r) => r.key === activeKey);
    if (!role) return null;
    const round = debateRound.get(step.stepId) ?? 1;
    const debateRole: DebateMessage["role"] = role.team === "bull" ? "bull" : role.team === "bear" ? "bear" : "judge";
    return step.debateMessages.find((m) => m.round === round && m.role === debateRole) ?? null;
  }

  for (const event of events) {
    const { event_type, data } = event;
    const stepId =
      (typeof data.step_id === "string" ? data.step_id : null) ??
      (typeof data.department_id === "string" ? (departmentToStepId.get(data.department_id) ?? null) : null);

    if (!stepId) {
      continue;
    }

    const step = stepModels.get(stepId);
    if (!step) {
      continue;
    }

    const markUpdated = () => {
      step.outputUpdatedAtSeq = Math.max(step.outputUpdatedAtSeq, event.seq);
    };

    if (event_type === "department.start") {
      step.currentRoleKey = null;
      activeRoleKeys.set(step.stepId, null);
      continue;
    }

    if (event_type === "debate.round_start") {
      const round = typeof data.round === "number" ? data.round : 1;
      debateRound.set(step.stepId, round);
      const judgeRole = step.roles.find((role) => role.kind === "judge");
      if (judgeRole?.content) {
        appendRoleContent(judgeRole, "\n\n");
      }
      continue;
    }

    if (event_type === "department.member_start") {
      const agentId = typeof data.agent_id === "string" ? data.agent_id : null;
      const role = step.roles.find((item) => item.agentId === agentId) ?? step.roles[0];
      if (!role) {
        continue;
      }
      role.status = "running";
      role.isStreaming = false;
      activeRoleKeys.set(step.stepId, role.key);
      step.currentRoleKey = role.key;
      if (role.content) {
        appendRoleContent(role, "\n\n");
      }
      // Create debate message for debate steps
      if (step.workMode === "debate" && (role.team === "bull" || role.team === "bear")) {
        const round = debateRound.get(step.stepId) ?? 1;
        const msg = upsertDebateMessage(step, round, role.team, role.agentName, false);
        msg.isStreaming = true;
      }
      continue;
    }

    if (event_type === "department.member_completed") {
      const agentId = typeof data.agent_id === "string" ? data.agent_id : null;
      const role = step.roles.find((item) => item.agentId === agentId);
      if (!role) {
        continue;
      }
      role.status = "completed";
      role.isStreaming = false;
      if (!role.content && typeof data.output_preview === "string") {
        role.content = data.output_preview;
      }
      // Finalize debate message
      if (step.workMode === "debate" && (role.team === "bull" || role.team === "bear")) {
        const round = debateRound.get(step.stepId) ?? 1;
        const msg = step.debateMessages.find((m) => m.round === round && m.role === role.team);
        if (msg) {
          msg.isStreaming = false;
          if (!msg.content) {
            const full = typeof data.output === "string" ? data.output : null;
            const preview = typeof data.output_preview === "string" ? data.output_preview : null;
            msg.content = full || preview || "";
          }
        }
      }
      activeRoleKeys.set(step.stepId, null);
      if (step.currentRoleKey === role.key) {
        step.currentRoleKey = null;
      }
      markUpdated();
      continue;
    }

    if (event_type === "department.manager_start") {
      const managerId = (typeof data.manager_id === "string" ? data.manager_id : null) ?? (typeof data.agent_id === "string" ? data.agent_id : null);
      const role =
        step.roles.find((item) => item.kind === "manager" && item.agentId === managerId) ?? step.roles.find((item) => item.kind === "manager");
      if (!role) {
        continue;
      }
      role.status = "running";
      role.isStreaming = false;
      activeRoleKeys.set(step.stepId, role.key);
      step.currentRoleKey = role.key;
      if (role.content) {
        appendRoleContent(role, "\n\n");
      }
      continue;
    }

    if (event_type === "agent.llm_start") {
      const roleKey = ensureActiveRole(step, activeRoleKeys);
      if (!roleKey) {
        continue;
      }
      markRoleStatus(step, roleKey, "running");
      step.currentRoleKey = roleKey;
      continue;
    }

    if (event_type === "agent.streaming_delta") {
      const roleKey = ensureActiveRole(step, activeRoleKeys);
      if (!roleKey) {
        continue;
      }
      const role = step.roles.find((item) => item.key === roleKey);
      if (!role) {
        continue;
      }
      role.status = "running";
      role.isStreaming = true;
      const delta = typeof data.delta === "string" ? data.delta : "";
      appendRoleContent(role, delta);
      // Append to debate message
      if (step.workMode === "debate") {
        const debateMsg = getActiveDebateMessage(step);
        if (debateMsg) {
          debateMsg.content += delta;
          debateMsg.isStreaming = true;
        }
      }
      step.currentRoleKey = roleKey;
      markUpdated();
      continue;
    }

    if (event_type === "agent.llm_end" || event_type === "agent.completed") {
      const roleKey = activeRoleKeys.get(step.stepId);
      if (!roleKey) {
        continue;
      }
      const role = step.roles.find((item) => item.key === roleKey);
      if (!role) {
        continue;
      }
      role.isStreaming = false;
      if (role.status === "pending") {
        role.status = "running";
      }
      fillRoleContentFromPreview(role, data.output_preview);
      if (role.content) {
        markUpdated();
      }
      continue;
    }

    if (event_type === "debate.judge_evaluation") {
      const role = step.roles.find((item) => item.kind === "judge");
      if (!role) {
        continue;
      }
      role.status = "running";
      role.isStreaming = false;
      if (!role.content) {
        const full = typeof data.evaluation === "string" ? data.evaluation : null;
        const preview = typeof data.evaluation_preview === "string" ? data.evaluation_preview : null;
        if (full || preview) role.content = full || preview || "";
      }
      // Create judge round message
      if (step.workMode === "debate") {
        const round = typeof data.round === "number" ? data.round : (debateRound.get(step.stepId) ?? 1);
        const msg = upsertDebateMessage(step, round, "judge", role.agentName, false);
        msg.isStreaming = false;
        if (!msg.content) {
          const full = typeof data.evaluation === "string" ? data.evaluation : null;
          const preview = typeof data.evaluation_preview === "string" ? data.evaluation_preview : null;
          msg.content = full || preview || "";
        }
      }
      activeRoleKeys.set(step.stepId, null);
      step.currentRoleKey = role.key;
      markUpdated();
      continue;
    }

    if (event_type === "debate.judge_verdict") {
      const role = step.roles.find((item) => item.kind === "judge");
      if (!role) {
        continue;
      }
      role.status = "completed";
      role.isStreaming = false;
      if (!role.content) {
        const full = typeof data.verdict === "string" ? data.verdict : null;
        const preview = typeof data.verdict_preview === "string" ? data.verdict_preview : null;
        if (full || preview) role.content = full || preview || "";
      }
      // Create verdict message
      if (step.workMode === "debate") {
        const msg = upsertDebateMessage(step, -1, "judge", role.agentName, true);
        msg.isStreaming = false;
        if (!msg.content) {
          const full = typeof data.verdict === "string" ? data.verdict : null;
          const preview = typeof data.verdict_preview === "string" ? data.verdict_preview : null;
          msg.content = full || preview || "";
        }
      }
      activeRoleKeys.set(step.stepId, null);
      step.currentRoleKey = role.key;
      markUpdated();
      continue;
    }

    if (event_type === "department.completed") {
      const finalStatus = step.status === "failed" ? "failed" : "completed";
      const activeKey = activeRoleKeys.get(step.stepId);
      const managerRole = step.roles.find((item) => item.kind === "manager");
      const fallbackRole = (activeKey ? step.roles.find((item) => item.key === activeKey) : null) ?? managerRole ?? step.roles[step.roles.length - 1];

      if (fallbackRole) {
        fallbackRole.status = finalStatus;
        fallbackRole.isStreaming = false;
        if (typeof data.final_result_preview === "string") {
          fillRoleContentFromPreview(fallbackRole, data.final_result_preview);
        }
      }

      for (const role of step.roles) {
        role.isStreaming = false;
      }

      activeRoleKeys.set(step.stepId, null);
      if (fallbackRole) {
        step.currentRoleKey = fallbackRole.key;
      }
      markUpdated();
    }
  }
}

export function buildWorkflowCollaborationModel({
  steps,
  departments,
  agents,
  collectorId,
  stepStatuses,
  stepRuns,
  events = [],
}: BuildWorkflowCollaborationModelArgs): WorkflowCollaborationModel {
  const departmentMap = new Map(departments.map((department) => [department.id, department]));
  const agentMap = new Map(agents.map((agent) => [agent.id, agent]));
  const stepRunMap = new Map((stepRuns ?? []).map((stepRun) => [stepRun.step_id, stepRun]));

  const COLLECTOR_STEP_ID = "__collector__";
  const hasCollector = Boolean(collectorId);
  const collectorStepRun = stepRunMap.get(COLLECTOR_STEP_ID);

  const stepModels = new Map<string, WorkflowCollaborationStepModel>();
  const departmentToStepId = new Map<string, string>();

  // Add collector step if workflow has a collector configured
  if (hasCollector) {
    const collectorAgent = collectorId ? agentMap.get(collectorId) : undefined;
    const collectorModel: WorkflowCollaborationStepModel = {
      stepId: COLLECTOR_STEP_ID,
      title: collectorAgent?.name ?? "数据采集",
      subtitle: "汇总前置数据",
      status: stepStatuses?.[COLLECTOR_STEP_ID] ?? collectorStepRun?.status ?? "pending",
      workMode: "collector",
      currentPhase: collectorStepRun?.current_phase ?? null,
      roles: [
        {
          key: `${COLLECTOR_STEP_ID}:collector`,
          kind: "agent",
          team: null,
          agentId: collectorId ?? null,
          agentName: collectorAgent?.name ?? "Collector",
          title: collectorAgent?.name ?? "数据采集",
          subtitle: "汇总前置数据",
          status: "pending",
          isStreaming: false,
          content: "",
          order: 0,
        },
      ],
      debateMessages: [],
      debateTotalRounds: null,
      currentRoleKey: null,
      outputUpdatedAtSeq: 0,
    };
    stepModels.set(COLLECTOR_STEP_ID, collectorModel);
    departmentToStepId.set(COLLECTOR_STEP_ID, COLLECTOR_STEP_ID);
  }

  for (const step of steps) {
    const department = step.department ? departmentMap.get(step.department) : undefined;
    const stepModel = createStepModel(step, department, stepRunMap.get(step.id), stepStatuses?.[step.id], agentMap);
    stepModels.set(step.id, stepModel);
    if (step.department) {
      departmentToStepId.set(step.department, step.id);
    }
    if (step.agent) {
      departmentToStepId.set(`__auto_dept_${step.agent}`, step.id);
    }
  }

  applyEventsToSteps(stepModels, departmentToStepId, events);

  const allStepIds = hasCollector ? [COLLECTOR_STEP_ID, ...steps.map((s) => s.id)] : steps.map((s) => s.id);
  const normalizedSteps = allStepIds.map((stepId) => {
    const stepModel = stepModels.get(stepId);
    if (!stepModel) {
      throw new Error(`Missing collaboration step model for ${stepId}`);
    }

    stepModel.status = stepStatuses?.[stepId] ?? stepModel.status;
    const normalizedStatus = toCollaborationStatus(stepModel.status);
    if (normalizedStatus === "failed") {
      for (const role of stepModel.roles) {
        if (role.status === "running") {
          role.status = "failed";
          role.isStreaming = false;
        }
      }
    }

    return stepModel;
  });

  // Build edges: collector → all root steps, then normal dependency edges
  const edges: WorkflowCollaborationEdgeModel[] = [];

  if (hasCollector) {
    // Find root steps (no dependencies or only depend on __start__/__collector__)
    const rootStepIds = steps
      .filter((step) => step.depends_on.every((dep) => dep === "__start__" || dep === "__end__" || dep === COLLECTOR_STEP_ID))
      .map((step) => step.id);
    for (const rootId of rootStepIds) {
      edges.push({ source: COLLECTOR_STEP_ID, target: rootId });
    }
  }

  // Normal dependency edges (excluding virtual nodes and collector refs)
  for (const step of steps) {
    for (const dep of step.depends_on) {
      if (dep === "__start__" || dep === "__end__" || dep === COLLECTOR_STEP_ID) continue;
      edges.push({ source: dep, target: step.id });
    }
  }

  return {
    steps: normalizedSteps,
    edges,
    collectorStepId: hasCollector ? COLLECTOR_STEP_ID : null,
  };
}
