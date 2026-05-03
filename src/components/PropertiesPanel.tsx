/**
 * PropertiesPanel.tsx
 * Shows editable properties for the selected member or assembly.
 */
import { useMemo } from 'react';
import { useStore } from '../store';
import { computeBuilding } from '../engine/geometry';
import type { MemberType } from '../types';

const MEMBER_TYPE_LABELS: Record<MemberType, string> = {
  stud:          'Stud',
  king_stud:     'King Stud',
  jack_stud:     'Jack Stud',
  cripple_stud:  'Cripple Stud',
  bottom_plate:  'Bottom Plate',
  top_plate:     'Top Plate',
  header:        'Header',
  rafter:        'Rafter',
  ridge_board:   'Ridge Board',
  collar_tie:    'Collar Tie',
  fascia:        'Fascia',
  skid:          'Foundation Skid',
  floor_joist:   'Floor Joist',
};

function Field({
  label,
  value,
  onChange,
  unit = '"',
}: {
  label: string;
  value: number | string;
  onChange?: (v: string) => void;
  unit?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5 border-b border-border last:border-0">
      <span className="text-xs text-gray-400 shrink-0">{label}</span>
      {onChange ? (
        <div className="flex items-center gap-1">
          <input
            type="number"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-20 bg-[#1a1a1a] text-white text-xs text-right rounded px-2 py-1 border border-border focus:border-accent outline-none"
          />
          <span className="text-xs text-gray-500">{unit}</span>
        </div>
      ) : (
        <span className="text-xs text-white font-mono">{value}{unit}</span>
      )}
    </div>
  );
}

export function PropertiesPanel() {
  const { config, selection, setSelection } = useStore();

  const computed = useMemo(() => computeBuilding(config), [config]);

  if (!selection) return null;

  // ── Member selection ──
  if (selection.type === 'member') {
    const member = computed.members.find((m) => m.id === selection.id);
    if (!member) return null;

    return (
      <div className="absolute top-4 left-4 w-64 bg-panel border border-border rounded-xl p-4 z-10">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-medium text-white uppercase tracking-wide">
            {MEMBER_TYPE_LABELS[member.type]}
          </span>
          <button onClick={() => setSelection(null)} className="text-gray-500 hover:text-white text-base leading-none">×</button>
        </div>
        {member.wall && (
          <Field label="Wall" value={member.wall.toUpperCase()} />
        )}
        <Field label="Framing" value={member.framingSize} unit="" />
        <Field label="Width" value={Math.round(member.dimensions.width * 10) / 10} />
        <Field label="Height" value={Math.round(member.dimensions.height * 10) / 10} />
        <Field label="Depth" value={Math.round(member.dimensions.depth * 10) / 10} />
        <Field label="X" value={Math.round(member.position.x * 10) / 10} />
        <Field label="Y" value={Math.round(member.position.y * 10) / 10} />
        <Field label="Z" value={Math.round(member.position.z * 10) / 10} />
      </div>
    );
  }

  // ── Building-level quick edits (available without any selection) ──
  return null;
}

// ─── Building stats bar ────────────────────────────────────────────────────

export function BuildingStats() {
  const { config, resetConfig } = useStore();
  const { footprint, walls } = config.building;

  return (
    <div className="absolute top-4 left-4 bg-panel border border-border rounded-xl px-4 py-3 z-10 flex items-center gap-6">
      <div>
        <p className="text-xs text-gray-500 mb-0.5">Name</p>
        <p className="text-sm text-white font-medium truncate max-w-[140px]">{config.meta.name}</p>
      </div>

      <div>
        <p className="text-xs text-gray-500 mb-0.5">Footprint</p>
        <p className="text-sm text-white font-mono">
          {Math.round(footprint.width / 12)}′ × {Math.round(footprint.depth / 12)}′
        </p>
      </div>

      <div>
        <p className="text-xs text-gray-500 mb-0.5">Wall ht</p>
        <p className="text-sm text-white font-mono">
          {Math.round(walls.height / 12)}′
        </p>
      </div>

      <div>
        <p className="text-xs text-gray-500 mb-0.5">Framing</p>
        <p className="text-sm text-white font-mono">{walls.framingSize} @ {walls.studSpacing}″ OC</p>
      </div>

      <div>
        <p className="text-xs text-gray-500 mb-0.5">Roof</p>
        <p className="text-sm text-white truncate max-w-[120px]">{config.building.roof.label}</p>
      </div>

      <button
        onClick={resetConfig}
        className="text-xs text-gray-500 hover:text-red-400 transition-colors ml-2 border border-border rounded px-2 py-1"
      >
        New
      </button>
    </div>
  );
}
