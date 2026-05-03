import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  BuildingConfig,
  ChatMessage,
  SelectionTarget,
} from './types';

// ─── Default she-shed config ───────────────────────────────────────────────
// 12x8 ft (144x96 in), 96" walls, gable roof 8/12 pitch
// Ridge height = half-width * (8/12) + wall height = 48 * 0.667 + 96 = 128"

function makeDefaultConfig(): BuildingConfig {
  const W = 144; // width inches
  const D = 96;  // depth inches
  const H = 96;  // wall height inches
  const ridgeH = H + (W / 2) * (8 / 12); // 8/12 pitch

  return {
    meta: {
      name: 'My Structure',
      createdAt: new Date().toISOString(),
      units: 'inches',
    },
    building: {
      footprint: { width: W, depth: D },
      walls: {
        height: H,
        framingSize: '2x4',
        studSpacing: 16,
      },
      roof: {
        label: 'gable, 8/12 pitch',
        framingSize: '2x6',
        rafterSpacing: 16,
        material: 'standing seam metal',
        color: '#8B2020',
        geometry: {
          ridgeLine: [
            { x: 0,   y: ridgeH, z: D / 2 },
            { x: W,   y: ridgeH, z: D / 2 },
          ],
          eavePoints: [
            { x: 0, y: H, z: 0 },
            { x: W, y: H, z: 0 },
            { x: W, y: H, z: D },
            { x: 0, y: H, z: D },
          ],
        },
      },
      openings: [],
      foundation: { type: 'skid', skidSize: '4x4' },
      sidingColor: '#c8a97a',
    },
  };
}

// ─── Store ─────────────────────────────────────────────────────────────────

interface AppState {
  config: BuildingConfig;
  selection: SelectionTarget;
  chat: ChatMessage[];
  chatOpen: boolean;

  // Config actions
  setConfig: (config: BuildingConfig) => void;
  patchConfig: (patch: Partial<BuildingConfig['building']>) => void;
  resetConfig: () => void;

  // Selection
  setSelection: (sel: SelectionTarget) => void;

  // Chat
  addMessage: (msg: ChatMessage) => void;
  setChatOpen: (open: boolean) => void;
}

export const useStore = create<AppState>()(
  persist(
    (set) => ({
      config: makeDefaultConfig(),
      selection: null,
      chat: [],
      chatOpen: false,

      setConfig: (config) => set({ config }),
      patchConfig: (patch) =>
        set((s) => ({
          config: {
            ...s.config,
            building: { ...s.config.building, ...patch },
          },
        })),
      resetConfig: () => set({ config: makeDefaultConfig(), chat: [], selection: null }),

      setSelection: (selection) => set({ selection }),

      addMessage: (msg) => set((s) => ({ chat: [...s.chat, msg] })),
      setChatOpen: (chatOpen) => set({ chatOpen }),
    }),
    {
      name: 'structure-builder-v1',
      // Only persist config and chat — selection is ephemeral
      partialize: (s) => ({ config: s.config, chat: s.chat }),
    },
  ),
);
