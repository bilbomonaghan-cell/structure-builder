import { Scene } from './components/Scene';
import { Chat } from './components/Chat';
import { PropertiesPanel, BuildingStats } from './components/PropertiesPanel';
import { useStore } from './store';

export default function App() {
  const { selection } = useStore();

  return (
    <div className="w-full h-full relative">
      {/* 3D viewport — full screen */}
      <Scene />

      {/* Top-left: building stats bar OR selected member properties */}
      {selection?.type === 'member' ? (
        <PropertiesPanel />
      ) : (
        <BuildingStats />
      )}

      {/* Bottom-right: AI chat button / panel */}
      <Chat />
    </div>
  );
}
