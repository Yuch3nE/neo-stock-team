import { create } from "zustand";
import type { SSEEvent, WorkflowRunResponse } from "@/types/api";

interface RunStreamState {
  activeRunId: string | null;
  runStatus: WorkflowRunResponse["status"] | null;
  events: SSEEvent[];
  /** department_id -> streaming delta 文本 */
  streamingDeltas: Record<string, string>;
  /** department_id -> 是否正在流式输出 */
  streamingActive: Record<string, boolean>;
  /** step_id -> status */
  stepStatuses: Record<string, string>;
  /** 事件计数器（用于给无 seq 的事件编号） */
  _eventCounter: number;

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
  streamingActive: {},
  stepStatuses: {},
  _eventCounter: 0,

  startRun: (runId) =>
    set({
      activeRunId: runId,
      runStatus: "pending",
      events: [],
      streamingDeltas: {},
      streamingActive: {},
      stepStatuses: {},
      _eventCounter: 0,
    }),

  appendEvent: (event) =>
    set((state) => {
      const newDeltas = { ...state.streamingDeltas };
      const newStepStatuses = { ...state.stepStatuses };
      const newStreamingActive = { ...state.streamingActive };
      const counter = state._eventCounter + 1;

      // 给事件分配显示序号
      const displayEvent: SSEEvent = {
        ...event,
        seq: event.seq > 0 ? event.seq : counter,
      };

      // 从事件中提取关键信息
      const { event_type, data } = event;
      if (event_type === "agent.streaming_delta") {
        const deptId = (data.department_id as string) ?? "unknown";
        newDeltas[deptId] = (newDeltas[deptId] ?? "") + ((data.delta as string) ?? "");
        newStreamingActive[deptId] = true;
      }
      if (event_type === "agent.llm_start") {
        const deptId = (data.department_id as string) ?? "unknown";
        newStreamingActive[deptId] = true;
      }
      if (event_type === "agent.llm_end" || event_type === "agent.completed") {
        const deptId = (data.department_id as string) ?? "unknown";
        newStreamingActive[deptId] = false;
      }
      if (event_type === "department.start") {
        const stepId = data.step_id as string;
        if (stepId) newStepStatuses[stepId] = "running";
      }
      if (event_type === "department.completed") {
        const stepId = data.step_id as string;
        if (stepId) newStepStatuses[stepId] = (data.failed as boolean) ? "failed" : "completed";
        const deptId = (data.department_id as string) ?? "unknown";
        newStreamingActive[deptId] = false;
      }

      return {
        events: [...state.events, displayEvent],
        streamingDeltas: newDeltas,
        streamingActive: newStreamingActive,
        stepStatuses: newStepStatuses,
        _eventCounter: counter,
      };
    }),

  setRunStatus: (status) => set({ runStatus: status }),

  clearRun: () =>
    set({
      activeRunId: null,
      runStatus: null,
      events: [],
      streamingDeltas: {},
      streamingActive: {},
      stepStatuses: {},
      _eventCounter: 0,
    }),
}));
