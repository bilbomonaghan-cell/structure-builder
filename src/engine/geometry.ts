/**
 * Geometry Engine
 *
 * Takes a BuildingConfig (Level 1) and produces ComputedBuilding (Level 2):
 * individual member positions for every stud, plate, rafter, etc.
 *
 * All units are inches. Scene origin is the SW corner of the building at floor level.
 * X = east, Y = up, Z = south (so north wall is at Z=0, south wall at Z=depth)
 */

import type {
  BuildingConfig,
  ComputedBuilding,
  ComputedMember,
  FramingSize,
  RoofPanel,
  Vec3,
  WallId,
  WallPanel,
} from '../types';
import { FRAMING_DIMS } from '../types';

let _idCounter = 0;
function uid(prefix: string) {
  return `${prefix}-${++_idCounter}`;
}

// ─── Wall framing ──────────────────────────────────────────────────────────

interface WallDef {
  id: WallId;
  /** Start corner (X,Z) */
  start: [number, number];
  /** End corner (X,Z) */
  end: [number, number];
  /** Which axis is the length axis */
  axis: 'x' | 'z';
  /** Outward normal direction (+1 or -1) for the Z normal */
  normal: number;
}

function buildWalls(W: number, D: number): WallDef[] {
  return [
    { id: 'north', start: [0, 0],   end: [W, 0],   axis: 'x', normal: -1 },
    { id: 'south', start: [0, D],   end: [W, D],   axis: 'x', normal:  1 },
    { id: 'west',  start: [0, 0],   end: [0, D],   axis: 'z', normal: -1 },
    { id: 'east',  start: [W, 0],   end: [W, D],   axis: 'z', normal:  1 },
  ];
}

function generateWallMembers(
  wall: WallDef,
  wallHeight: number,
  framingSize: FramingSize,
  studSpacing: number,
  openings: BuildingConfig['building']['openings'],
): ComputedMember[] {
  const members: ComputedMember[] = [];
  const { width: tw, depth: td } = FRAMING_DIMS[framingSize];

  const wallLength = wall.axis === 'x'
    ? Math.abs(wall.end[0] - wall.start[0])
    : Math.abs(wall.end[1] - wall.start[1]);

  // Studs run vertically; the wall runs along axis
  // Position studs at their center along the wall length axis
  const wallOpenings = openings.filter((o) => o.wall === wall.id);

  // ── Bottom plate ──
  const bpCenter = wallLength / 2;
  members.push({
    id: uid('bp'),
    type: 'bottom_plate',
    wall: wall.id,
    position: wallAxisToWorld(wall, bpCenter, tw / 2, 0),
    dimensions: { width: wallLength, height: tw, depth: td },
    rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
    framingSize,
  });

  // ── Double top plate ──
  for (let i = 0; i < 2; i++) {
    members.push({
      id: uid('tp'),
      type: 'top_plate',
      wall: wall.id,
      position: wallAxisToWorld(wall, bpCenter, wallHeight - tw / 2 - i * tw, 0),
      dimensions: { width: wallLength, height: tw, depth: td },
      rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
      framingSize,
    });
  }

  // ── Studs ──
  const studPositions = computeStudPositions(wallLength, studSpacing, wallOpenings);
  const studHeight = wallHeight - tw * 3; // floor-to-ceiling between plates

  for (const pos of studPositions) {
    const openingAt = wallOpenings.find(
      (o) => Math.abs(o.centerX - pos) < o.roughOpening.width / 2 + tw,
    );

    if (openingAt) {
      // King stud (full height)
      const side = pos < openingAt.centerX ? -1 : 1;
      const kingX = openingAt.centerX + side * (openingAt.roughOpening.width / 2 + tw / 2);

      members.push({
        id: uid('ks'),
        type: 'king_stud',
        wall: wall.id,
        position: wallAxisToWorld(wall, kingX, tw + studHeight / 2, 0),
        dimensions: { width: tw, height: studHeight, depth: td },
        rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
        framingSize,
      });

      // Jack stud (supports header)
      const jackHeight = openingAt.sillHeight + openingAt.roughOpening.height;
      members.push({
        id: uid('jk'),
        type: 'jack_stud',
        wall: wall.id,
        position: wallAxisToWorld(
          wall,
          openingAt.centerX + side * (openingAt.roughOpening.width / 2 - tw / 2),
          tw + jackHeight / 2,
          0,
        ),
        dimensions: { width: tw, height: jackHeight, depth: td },
        rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
        framingSize,
      });

      // Header
      members.push({
        id: uid('hdr'),
        type: 'header',
        wall: wall.id,
        position: wallAxisToWorld(
          wall,
          openingAt.centerX,
          tw + jackHeight + tw / 2,
          0,
        ),
        dimensions: { width: openingAt.roughOpening.width + tw * 2, height: tw, depth: td },
        rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
        framingSize,
      });

      // Cripple studs above header if any
      const crippleHeight = studHeight - jackHeight - tw;
      if (crippleHeight > 0) {
        for (let cx = openingAt.centerX - openingAt.roughOpening.width / 2 + studSpacing;
          cx < openingAt.centerX + openingAt.roughOpening.width / 2;
          cx += studSpacing) {
          members.push({
            id: uid('cs'),
            type: 'cripple_stud',
            wall: wall.id,
            position: wallAxisToWorld(
              wall, cx, tw + jackHeight + tw + crippleHeight / 2, 0,
            ),
            dimensions: { width: tw, height: crippleHeight, depth: td },
            rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
            framingSize,
          });
        }
      }
    } else {
      members.push({
        id: uid('st'),
        type: 'stud',
        wall: wall.id,
        position: wallAxisToWorld(wall, pos, tw + studHeight / 2, 0),
        dimensions: { width: tw, height: studHeight, depth: td },
        rotation: wall.axis === 'z' ? { x: 0, y: Math.PI / 2, z: 0 } : { x: 0, y: 0, z: 0 },
        framingSize,
      });
    }
  }

  return members;
}

function computeStudPositions(
  wallLength: number,
  spacing: number,
  _openings: BuildingConfig['building']['openings'],
): number[] {
  const positions: number[] = [];
  // Start from left, first stud at 0 (corner), then every spacing
  positions.push(0);
  for (let x = spacing; x < wallLength - spacing / 2; x += spacing) {
    positions.push(x);
  }
  positions.push(wallLength);
  return positions;
}

/**
 * Convert a position along a wall axis to world XYZ.
 * axisPos = distance along wall from start corner
 * yPos    = height from floor
 * depth   = offset from wall face (0 = wall face centerline)
 */
function wallAxisToWorld(
  wall: WallDef,
  axisPos: number,
  yPos: number,
  _depth: number,
): Vec3 {
  const { width: tw } = FRAMING_DIMS['2x4']; // wall thickness offset
  const halfThick = tw / 2;

  if (wall.axis === 'x') {
    return {
      x: wall.start[0] + axisPos,
      y: yPos,
      z: wall.start[1] + wall.normal * halfThick,
    };
  } else {
    return {
      x: wall.start[0] + wall.normal * halfThick,
      y: yPos,
      z: wall.start[1] + axisPos,
    };
  }
}

// ─── Roof framing ──────────────────────────────────────────────────────────

function generateRoofMembers(
  config: BuildingConfig['building']['roof'],
  footprint: { width: number; depth: number },
): ComputedMember[] {
  const members: ComputedMember[] = [];
  const { width: tw, depth: td } = FRAMING_DIMS[config.framingSize];
  const { ridgeLine, eavePoints } = config.geometry;

  // Ridge board
  if (ridgeLine.length >= 2) {
    const ridgeStart = ridgeLine[0];
    const ridgeEnd = ridgeLine[ridgeLine.length - 1];
    const ridgeLen = Math.sqrt(
      Math.pow(ridgeEnd.x - ridgeStart.x, 2) +
      Math.pow(ridgeEnd.z - ridgeStart.z, 2),
    );
    const ridgeCx = (ridgeStart.x + ridgeEnd.x) / 2;
    const ridgeCy = (ridgeStart.y + ridgeEnd.y) / 2;
    const ridgeCz = (ridgeStart.z + ridgeEnd.z) / 2;

    members.push({
      id: uid('rdg'),
      type: 'ridge_board',
      position: { x: ridgeCx, y: ridgeCy, z: ridgeCz },
      dimensions: { width: ridgeLen, height: td, depth: tw },
      rotation: { x: 0, y: Math.PI / 2, z: 0 },
      framingSize: config.framingSize,
    });
  }

  // Rafters: one pair per spacing interval along ridge
  const ridgeStart = ridgeLine[0];
  const ridgeEnd = ridgeLine[ridgeLine.length - 1];
  const ridgeLen = ridgeEnd.x - ridgeStart.x;
  const ridgeY = ridgeStart.y;
  const ridgeZ = ridgeStart.z;

  for (let rx = ridgeStart.x; rx <= ridgeStart.x + ridgeLen; rx += config.rafterSpacing) {
    // Front rafter (south slope): ridge to south eave
    const southEaveY = eavePoints.find((p) => p.z > ridgeZ)?.y ?? ridgeY - 24;
    const southEaveZ = footprint.depth;

    const dySouth = ridgeY - southEaveY;
    const dzSouth = ridgeZ - southEaveZ;
    const lenSouth = Math.sqrt(dySouth * dySouth + dzSouth * dzSouth);
    const angleSouth = Math.atan2(dySouth, -dzSouth);

    members.push({
      id: uid('raf-s'),
      type: 'rafter',
      position: {
        x: rx,
        y: (ridgeY + southEaveY) / 2,
        z: (ridgeZ + southEaveZ) / 2,
      },
      dimensions: { width: tw, height: td, depth: lenSouth },
      rotation: { x: angleSouth, y: 0, z: 0 },
      framingSize: config.framingSize,
    });

    // Back rafter (north slope): ridge to north eave
    const northEaveY = eavePoints.find((p) => p.z <= ridgeZ)?.y ?? ridgeY - 24;
    const northEaveZ = 0;

    const dyNorth = ridgeY - northEaveY;
    const dzNorth = ridgeZ - northEaveZ;
    const lenNorth = Math.sqrt(dyNorth * dyNorth + dzNorth * dzNorth);
    const angleNorth = Math.atan2(dyNorth, dzNorth);

    members.push({
      id: uid('raf-n'),
      type: 'rafter',
      position: {
        x: rx,
        y: (ridgeY + northEaveY) / 2,
        z: (ridgeZ + northEaveZ) / 2,
      },
      dimensions: { width: tw, height: td, depth: lenNorth },
      rotation: { x: -angleNorth, y: 0, z: 0 },
      framingSize: config.framingSize,
    });
  }

  return members;
}

// ─── Roof panels ──────────────────────────────────────────────────────────

function generateRoofPanels(config: BuildingConfig['building']['roof']): RoofPanel[] {
  const { ridgeLine, eavePoints } = config.geometry;
  if (ridgeLine.length < 2 || eavePoints.length < 4) return [];

  const [r0, r1] = [ridgeLine[0], ridgeLine[ridgeLine.length - 1]];
  // eavePoints: [NW, NE, SE, SW] — index by Z to find north vs south
  const sorted = [...eavePoints].sort((a, b) => a.z - b.z);
  const [nw, ne] = sorted;
  const [sw, se] = sorted.slice(-2);

  return [
    // North slope
    {
      id: 'roof-north',
      vertices: [r0, r1, ne, nw],
      color: config.color,
    },
    // South slope
    {
      id: 'roof-south',
      vertices: [r0, r1, se, sw],
      color: config.color,
    },
  ];
}

// ─── Wall panels ──────────────────────────────────────────────────────────

function generateWallPanels(
  walls: WallDef[],
  wallHeight: number,
  color: string,
): WallPanel[] {
  return walls.map((wall) => {
    const wallLength = wall.axis === 'x'
      ? Math.abs(wall.end[0] - wall.start[0])
      : Math.abs(wall.end[1] - wall.start[1]);

    const cx = wall.axis === 'x'
      ? wall.start[0] + wallLength / 2
      : wall.start[0];
    const cz = wall.axis === 'x'
      ? wall.start[1]
      : wall.start[1] + wallLength / 2;

    return {
      id: `wall-panel-${wall.id}`,
      wall: wall.id,
      position: { x: cx, y: wallHeight / 2, z: cz },
      dimensions: { width: wallLength, height: wallHeight },
      color,
    };
  });
}

// ─── Foundation skids ─────────────────────────────────────────────────────

function generateFoundation(
  footprint: { width: number; depth: number },
  foundation: BuildingConfig['building']['foundation'],
): ComputedMember[] {
  const members: ComputedMember[] = [];
  if (foundation.type !== 'skid') return members;

  const skidSize = foundation.skidSize ?? '4x4';
  const { width: sw, depth: sd } = FRAMING_DIMS[skidSize];
  const skidY = -sd / 2; // sit on grade

  // Two perimeter skids (front and back) + one center
  const positions = [0, footprint.depth / 2, footprint.depth];
  for (const z of positions) {
    members.push({
      id: uid('skid'),
      type: 'skid',
      position: { x: footprint.width / 2, y: skidY, z },
      dimensions: { width: footprint.width, height: sd, depth: sw },
      framingSize: skidSize,
    });
  }

  return members;
}

// ─── Main export ──────────────────────────────────────────────────────────

export function computeBuilding(config: BuildingConfig): ComputedBuilding {
  _idCounter = 0; // reset for deterministic IDs
  const { footprint, walls: wallSpec, roof, openings, foundation, sidingColor } = config.building;
  const { width: W, depth: D } = footprint;

  const wallDefs = buildWalls(W, D);
  const members: ComputedMember[] = [];

  // Foundation
  members.push(...generateFoundation(footprint, foundation));

  // Wall framing
  for (const wall of wallDefs) {
    members.push(
      ...generateWallMembers(wall, wallSpec.height, wallSpec.framingSize, wallSpec.studSpacing, openings),
    );
  }

  // Roof framing
  members.push(...generateRoofMembers(roof, footprint));

  const roofPanels = generateRoofPanels(roof);
  const wallPanels = generateWallPanels(wallDefs, wallSpec.height, sidingColor);

  return { members, roofPanels, wallPanels };
}
