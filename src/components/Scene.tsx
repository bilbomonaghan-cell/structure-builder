/**
 * Scene.tsx
 * Main Three.js canvas + building renderer.
 * Uses instanced meshes for performance — all members of the same framing size
 * share one draw call.
 */
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { computeBuilding } from '../engine/geometry';
import { useStore } from '../store';
import type { ComputedMember, MemberType, RoofPanel, WallPanel } from '../types';

// ─── Color scheme (flat, no lighting) ─────────────────────────────────────
const MEMBER_COLORS: Record<MemberType, string> = {
  stud:          '#d4a574',
  king_stud:     '#c8956a',
  jack_stud:     '#c8956a',
  cripple_stud:  '#c89a70',
  bottom_plate:  '#b8864a',
  top_plate:     '#b8864a',
  header:        '#a07040',
  rafter:        '#c09060',
  ridge_board:   '#a08050',
  collar_tie:    '#b09060',
  fascia:        '#906840',
  skid:          '#7a6040',
  floor_joist:   '#c49060',
};

const SELECTED_COLOR = '#3b82f6';

// ─── Instanced framing mesh ────────────────────────────────────────────────

function FramingInstances({
  members,
  selectedId,
  onSelect,
}: {
  members: ComputedMember[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  // Group members by type for instancing
  const byType = useMemo(() => {
    const map = new Map<MemberType, ComputedMember[]>();
    for (const m of members) {
      if (!map.has(m.type)) map.set(m.type, []);
      map.get(m.type)!.push(m);
    }
    return map;
  }, [members]);

  return (
    <>
      {[...byType.entries()].map(([type, group]) => (
        <InstancedGroup
          key={type}
          members={group}
          color={MEMBER_COLORS[type]}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      ))}
    </>
  );
}

function InstancedGroup({
  members,
  color,
  selectedId,
  onSelect,
}: {
  members: ComputedMember[];
  color: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  // Build instance matrices
  useMemo(() => {
    if (!meshRef.current) return;
    const matrix = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const rot = new THREE.Euler();
    const scale = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const instanceColor = new THREE.Color();

    members.forEach((m, i) => {
      // Convert inches to scene units (1 unit = 1 inch)
      pos.set(m.position.x, m.position.y, m.position.z);
      rot.set(
        m.rotation?.x ?? 0,
        m.rotation?.y ?? 0,
        m.rotation?.z ?? 0,
      );
      scale.set(m.dimensions.width, m.dimensions.height, m.dimensions.depth);
      quat.setFromEuler(rot);
      matrix.compose(pos, quat, scale);
      meshRef.current!.setMatrixAt(i, matrix);

      // Highlight selected
      instanceColor.set(m.id === selectedId ? SELECTED_COLOR : color);
      meshRef.current!.setColorAt(i, instanceColor);
    });

    meshRef.current.instanceMatrix.needsUpdate = true;
    if (meshRef.current.instanceColor) {
      meshRef.current.instanceColor.needsUpdate = true;
    }
  }, [members, selectedId, color]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, members.length]}
      onClick={(e) => {
        e.stopPropagation();
        const idx = e.instanceId;
        if (idx != null && members[idx]) onSelect(members[idx].id);
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial vertexColors />
    </instancedMesh>
  );
}

// ─── Roof surface panels ───────────────────────────────────────────────────

function RoofSurfaces({ panels }: { panels: RoofPanel[] }) {
  return (
    <>
      {panels.map((panel) => {
        const verts = panel.vertices;
        if (verts.length < 3) return null;

        // Build a simple quad/triangle geometry from vertices
        const geometry = new THREE.BufferGeometry();
        const positions: number[] = [];

        if (verts.length === 4) {
          // Two triangles
          const order = [0, 1, 2, 0, 2, 3];
          for (const i of order) {
            positions.push(verts[i].x, verts[i].y, verts[i].z);
          }
        } else {
          for (const v of verts) positions.push(v.x, v.y, v.z);
        }

        geometry.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(positions, 3),
        );
        geometry.computeVertexNormals();

        return (
          <mesh key={panel.id} geometry={geometry}>
            <meshBasicMaterial color={panel.color} side={THREE.DoubleSide} transparent opacity={0.85} />
          </mesh>
        );
      })}
    </>
  );
}

// ─── Wall surface panels ───────────────────────────────────────────────────

function WallSurfaces({ panels }: { panels: WallPanel[] }) {
  return (
    <>
      {panels.map((p) => {
        const isEW = p.wall === 'east' || p.wall === 'west';
        return (
          <mesh
            key={p.id}
            position={[p.position.x, p.position.y, p.position.z]}
            rotation={isEW ? [0, Math.PI / 2, 0] : [0, 0, 0]}
          >
            <planeGeometry args={[p.dimensions.width, p.dimensions.height]} />
            <meshBasicMaterial color={p.color} side={THREE.DoubleSide} transparent opacity={0.3} />
          </mesh>
        );
      })}
    </>
  );
}

// ─── Main Scene ────────────────────────────────────────────────────────────

export function Scene() {
  const { config, selection, setSelection } = useStore();

  const computed = useMemo(() => computeBuilding(config), [config]);

  const selectedMemberId =
    selection?.type === 'member' ? selection.id : null;

  const { width: W, depth: D } = config.building.footprint;

  return (
    <Canvas
      camera={{
        position: [W * 0.8, W * 0.6, D * 1.6],
        fov: 45,
        near: 1,
        far: 10000,
      }}
      style={{ background: '#1a1a1a' }}
      onPointerMissed={() => setSelection(null)}
    >
      <OrbitControls
        target={[W / 2, config.building.walls.height / 2, D / 2]}
        enableDamping
        dampingFactor={0.08}
      />

      {/* Ground grid */}
      <Grid
        args={[2000, 2000]}
        position={[W / 2, -1, D / 2]}
        cellSize={12}
        cellThickness={0.5}
        cellColor="#333"
        sectionSize={96}
        sectionThickness={1}
        sectionColor="#444"
        fadeDistance={2000}
        fadeStrength={1}
        infiniteGrid
      />

      {/* Wall fill (semi-transparent exterior color) */}
      <WallSurfaces panels={computed.wallPanels} />

      {/* Framing members */}
      <FramingInstances
        members={computed.members}
        selectedId={selectedMemberId}
        onSelect={(id) => setSelection({ type: 'member', id })}
      />

      {/* Roof surface */}
      <RoofSurfaces panels={computed.roofPanels} />
    </Canvas>
  );
}
