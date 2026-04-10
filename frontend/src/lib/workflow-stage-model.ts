import type { WorkflowCollaborationEdgeModel, WorkflowCollaborationModel, WorkflowCollaborationStepModel } from "@/lib/workflow-collaboration";

export type WorkflowStageType = "parallel" | "debate" | "decision" | "single" | "collaboration";

export interface WorkflowStageModel {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  type: WorkflowStageType;
  status: string;
  stepIds: string[];
  steps: WorkflowCollaborationStepModel[];
  currentStepId: string | null;
  runningSteps: number;
  completedSteps: number;
  failedSteps: number;
  pendingSteps: number;
  outputUpdatedAtSeq: number;
}

export interface WorkflowStageCollection {
  stages: WorkflowStageModel[];
  stepToStageId: Record<string, string>;
}

function computeStepDepths(model: WorkflowCollaborationModel) {
  const depthMap = new Map<string, number>();
  const parents = new Map<string, string[]>();

  for (const step of model.steps) {
    parents.set(step.stepId, []);
  }
  for (const edge of model.edges) {
    parents.set(edge.target, [...(parents.get(edge.target) ?? []), edge.source]);
  }

  const resolveDepth = (stepId: string): number => {
    const existing = depthMap.get(stepId);
    if (existing !== undefined) {
      return existing;
    }

    const upstream = parents.get(stepId) ?? [];
    const depth = upstream.length === 0 ? 0 : Math.max(...upstream.map((parentId) => resolveDepth(parentId))) + 1;

    depthMap.set(stepId, depth);
    return depth;
  };

  for (const step of model.steps) {
    resolveDepth(step.stepId);
  }

  return depthMap;
}

function inferStageType(steps: WorkflowCollaborationStepModel[]): WorkflowStageType {
  if (steps.some((step) => step.workMode === "debate")) {
    return "debate";
  }
  if (steps.some((step) => step.roles.some((role) => role.kind === "judge" || role.kind === "manager"))) {
    return "decision";
  }
  if (steps.every((step) => step.workMode === "single")) {
    return "single";
  }
  if (steps.length > 1) {
    return "parallel";
  }
  return "collaboration";
}

function inferStageTitle(type: WorkflowStageType) {
  switch (type) {
    case "debate":
      return "研究辩论";
    case "decision":
      return "裁决收口";
    case "single":
      return "单点执行";
    case "parallel":
      return "并行分析";
    default:
      return "协作分析";
  }
}

function inferStageStatus(steps: WorkflowCollaborationStepModel[]) {
  const runningSteps = steps.filter((step) => step.status === "running").length;
  const failedSteps = steps.filter((step) => step.status === "failed").length;
  const completedSteps = steps.filter((step) => step.status === "completed").length;

  if (runningSteps > 0) {
    return "running";
  }
  if (failedSteps > 0) {
    return "failed";
  }
  if (completedSteps === steps.length) {
    return "completed";
  }
  return "pending";
}

function buildStageSubtitle(stageTitle: string, steps: WorkflowCollaborationStepModel[]) {
  const runningSteps = steps.filter((step) => step.status === "running").length;
  const completedSteps = steps.filter((step) => step.status === "completed").length;
  const failedSteps = steps.filter((step) => step.status === "failed").length;

  if (runningSteps > 0) {
    return `${stageTitle} · ${runningSteps} 个步骤运行中`;
  }
  if (failedSteps > 0) {
    return `${stageTitle} · ${failedSteps} 个步骤失败`;
  }
  if (completedSteps === steps.length) {
    return `${stageTitle} · 全部步骤已完成`;
  }
  return `${stageTitle} · ${steps.length} 个步骤等待执行`;
}

export function buildWorkflowStageModel(model: WorkflowCollaborationModel): WorkflowStageCollection {
  const depthMap = computeStepDepths(model);
  const layerMap = new Map<number, WorkflowCollaborationStepModel[]>();

  for (const step of model.steps) {
    const depth = depthMap.get(step.stepId) ?? 0;
    layerMap.set(depth, [...(layerMap.get(depth) ?? []), step]);
  }

  const sortedDepths = [...layerMap.keys()].sort((left, right) => left - right);
  const stepToStageId: Record<string, string> = {};

  const stages = sortedDepths.map((depth, index) => {
    const steps = (layerMap.get(depth) ?? []).sort((left, right) => right.outputUpdatedAtSeq - left.outputUpdatedAtSeq);
    const type = inferStageType(steps);
    const stageTitle = inferStageTitle(type);
    const currentStepId = steps.find((step) => step.status === "running")?.stepId ?? null;
    const outputUpdatedAtSeq = Math.max(...steps.map((step) => step.outputUpdatedAtSeq), 0);
    const stageId = `stage-${depth}`;

    for (const step of steps) {
      stepToStageId[step.stepId] = stageId;
    }

    return {
      id: stageId,
      index,
      title: `${String(index + 1).padStart(2, "0")} · ${stageTitle}`,
      subtitle: buildStageSubtitle(stageTitle, steps),
      type,
      status: inferStageStatus(steps),
      stepIds: steps.map((step) => step.stepId),
      steps,
      currentStepId,
      runningSteps: steps.filter((step) => step.status === "running").length,
      completedSteps: steps.filter((step) => step.status === "completed").length,
      failedSteps: steps.filter((step) => step.status === "failed").length,
      pendingSteps: steps.filter((step) => step.status === "pending").length,
      outputUpdatedAtSeq,
    } satisfies WorkflowStageModel;
  });

  return { stages, stepToStageId };
}

export function filterWorkflowCollaborationModel(model: WorkflowCollaborationModel, stepIds: string[]): WorkflowCollaborationModel {
  const visibleStepIds = new Set(stepIds);

  return {
    steps: model.steps.filter((step) => visibleStepIds.has(step.stepId)),
    edges: model.edges.filter((edge: WorkflowCollaborationEdgeModel) => visibleStepIds.has(edge.source) && visibleStepIds.has(edge.target)),
    collectorStepId: model.collectorStepId && visibleStepIds.has(model.collectorStepId) ? model.collectorStepId : null,
  };
}
