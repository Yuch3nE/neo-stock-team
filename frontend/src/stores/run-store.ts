import { create } from "zustand";
import type { SSEEvent, WorkflowRunResponse } from "@/types/api";

interface RunStreamState {
  activeRunId: string | null;
  runStatus: WorkflowRunResponse["status"] | null;
  events: SSEEvent[];
  /** department_id -> streaming delta 文本 */
  streamingDeltas: Record<string, string>;
  /** step_id -> status */
  stepStatuses: Record<string, string>;

  startRun: (runId: string) => void;
  appendEvent: (event: SSEEvent) => void;
  setRunStatus: (status: WorkflowRunResponse["status"]) => void;
  clearRun: () => void;
}

export const useRunStore = create<RunStreamState>((set) => ({
  activeRunId: null,
  runStatus: null,
  events: [],
  streamingDeltas: {},
  stepStatuses: {},

  startRun: (runId) =>
    set({
      activeRunId: runId,
      runStatus: "pending",
      events: [],
      streamingDeltas: {},
      stepStatuses: {},
    }),

  appendEvent: (event) =>
    set((state) => {
      const newDeltas = { ...state.streamingDeltas };
      const newStepStatuses = { ...state.stepStatuses };

      // 从事件中提取关键信息
      const { event_type, data } = event;
      if (event_type === "agent.streaming_delta") {
        const deptId = (data.department_id as string) ?? "unknown";
        newDeltas[deptId] = (newDeltas[deptId] ?? "") + ((data.delta as string) ?? "");
      }
      if (event_type === "department.start") {
        const stepId = data.step_id as string;
        if (stepId) newStepStatuses[stepId] = "running";
      }
      if (event_type === "department.completed") {
        const stepId = data.step_id as string;
        if (stepId)
          newStepStatuses[stepId] = (data.failed as boolean) ? "failed" : "completed";
      }

      return {
        events: [...state.events, event],
        streamingDeltas: newDeltas,
        stepStatuses: newStepStatuses,
      };
    }),

  setRunStatus: (status) => set({ runStatus: status }),

  clearRun: () =>
    set({
      activeRunId: null,
      runStatus: null,
      events: [],
      streamingDeltas: {},
      stepStatuses: {},
    }),
}));
