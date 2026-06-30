import { create, type StateCreator, type StoreApi, type UseBoundStore } from "zustand";

export type AppStore<TState extends object> = UseBoundStore<StoreApi<TState>>;

export function createAppStore<TState extends object>(creator: StateCreator<TState>): AppStore<TState> {
  return create<TState>()(creator);
}
