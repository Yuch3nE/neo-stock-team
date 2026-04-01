import { create } from "zustand";
import type { UserResponse } from "@/types/api";

interface AuthState {
  accessToken: string | null;
  user: UserResponse | null;
  setAccessToken: (token: string) => void;
  setUser: (user: UserResponse) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  setAccessToken: (token) => set({ accessToken: token }),
  setUser: (user) => set({ user }),
  logout: () => set({ accessToken: null, user: null }),
}));
