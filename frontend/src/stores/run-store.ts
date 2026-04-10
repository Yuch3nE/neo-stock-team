import { create } from "zustand";
import type { SSEEvent, WorkflowRunResponse } from "@/types/api";

interface DepartmentInfo {
  id: string;
  name: string;
}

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
  /** SSE 事件中发现的 department 信息 */
  discoveredDepartments: DepartmentInfo[];
  /** 事件计数器（用于给无 seq 的事件编号） */
  _eventCounter: number;

  startRun: (runId: string) => void;
  appendEvent: (event: SSEEvent) => void;
  setRunStatus: (status: WorkflowRunResponse["status"]) => void;
  clearRun: () => void;
}

export type { DepartmentInfo };

export const useRunStore = create<RunStreamState>((set) => ({
  activeRunId: null,
  runStatus: null,
  events: [],
  streamingDeltas: {},
  streamingActive: {},
  stepStatuses: {},
  discoveredDepartments: [],
  _eventCounter: 0,

  startRun: (runId) =>
    set({
      activeRunId: runId,
      runStatus: "pending",
      events: [],
      streamingDeltas: {},
      streamingActive: {},
      stepStatuses: {},
      discoveredDepartments: [],
      _eventCounter: 0,
    }),

  appendEvent: (event) =>
    set((state) => {
      const newDeltas = { ...state.streamingDeltas };
      const newStepStatuses = { ...state.stepStatuses };
      const newStreamingActive = { ...state.streamingActive };
      let discoveredDepartments = state.discoveredDepartments;
      const counter = state._eventCounter + 1;

      // 给事件分配显示序号
      const displayEvent: SSEEvent = {
        ...event,
        seq: event.seq > 0 ? event.seq : counter,
        receivedAt: Date.now(),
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
        // 从事件中发现 department 信息
        const deptId = data.department_id as string;
        const deptName = (data.department_name as string) || deptId;
        if (deptId && !discoveredDepartments.some((d) => d.id === deptId)) {
          discoveredDepartments = [...discoveredDepartments, { id: deptId, name: deptName }];
        }
      }
      if (event_type === "department.completed") {
        const stepId = data.step_id as string;
        if (stepId) newStepStatuses[stepId] = (data.failed as boolean) ? "failed" : "completed";
        const deptId = (data.department_id as string) ?? "unknown";
        newStreamingActive[deptId] = false;
        // 断线重连或页面刷新时，从持久化事件恢复输出内容
        const finalResult = data.final_result as string | undefined;
        if (finalResult && !newDeltas[deptId]) {
          newDeltas[deptId] = finalResult;
        }
      }

      return {
        events: [...state.events, displayEvent],
        streamingDeltas: newDeltas,
        streamingActive: newStreamingActive,
        stepStatuses: newStepStatuses,
        discoveredDepartments,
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
      discoveredDepartments: [],
      _eventCounter: 0,
    }),
}));
