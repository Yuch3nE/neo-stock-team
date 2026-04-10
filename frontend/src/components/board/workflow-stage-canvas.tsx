"use client";

import { WorkflowCollaborationGraph } from "@/components/board/workflow-collaboration-graph";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import type { WorkflowCollaborationModel } from "@/lib/workflow-collaboration";

interface WorkflowStageCanvasProps {
  model: WorkflowCollaborationModel;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string) => void;
}

export function WorkflowStageCanvas({ model, selectedStepId, onSelectStep }: WorkflowStageCanvasProps) {
  return (
    <WorkspacePanel title="协作流程图" description="点击节点可聚焦对应步骤的角色输出。">
      <WorkflowCollaborationGraph model={model} selectedStepId={selectedStepId} onSelectStep={onSelectStep} height={680} />
    </WorkspacePanel>
  );
}
