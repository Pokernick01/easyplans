import type { Point } from '@/types/geometry';
import * as vec from '@/engine/math/vector';
import { nearestPointOnSegment, segmentIntersection } from '@/engine/math/line';

export interface RoomWall {
  id: string;
  start: Point;
  end: Point;
  thickness?: number;
}

export interface DetectedRoom {
  wallIds: string[];
  /** Outline along the wall centerlines. */
  polygon: Point[];
  /** Area inside the centerlines, in square meters. */
  area: number;
}

/** Endpoints closer than this are treated as the same corner (meters). */
const MERGE_EPSILON = 0.15;
/** Faces smaller than this come from rounding, not from rooms. */
const MIN_FACE_AREA = 0.01;

interface Node {
  position: Point;
  neighbors: number[];
}

/** Undirected edge key, smallest node first. */
function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

/**
 * Build a planar graph from wall centerlines. Walls are split wherever another
 * wall ends on them or crosses them, so a partition that stops in the middle of
 * an exterior wall still separates two rooms.
 */
function buildGraph(walls: RoomWall[]): { nodes: Node[]; edges: Map<string, string[]> } {
  const nodes: Node[] = [];

  function nodeAt(point: Point): number {
    let best = -1;
    let bestDistance = MERGE_EPSILON;
    for (let i = 0; i < nodes.length; i++) {
      const d = vec.distance(point, nodes[i].position);
      if (d < bestDistance) {
        best = i;
        bestDistance = d;
      }
    }
    if (best >= 0) return best;
    nodes.push({ position: { ...point }, neighbors: [] });
    return nodes.length - 1;
  }

  const ends = walls.map((wall) => [nodeAt(wall.start), nodeAt(wall.end)] as const);
  const stops: Array<Array<{ t: number; node: number }>> = walls.map((_, i) => [
    { t: 0, node: ends[i][0] },
    { t: 1, node: ends[i][1] },
  ]);

  // A wall ending against the side of another wall.
  const wallEndNodes = [...new Set(ends.flat())];
  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i];
    if (ends[i][0] === ends[i][1]) continue;
    const reach = Math.max(MERGE_EPSILON, (wall.thickness ?? 0) / 2 + 0.02);
    for (const node of wallEndNodes) {
      if (node === ends[i][0] || node === ends[i][1]) continue;
      const hit = nearestPointOnSegment(nodes[node].position, wall);
      if (hit.distance > reach || hit.t <= 0 || hit.t >= 1) continue;
      nodes[node].position = { x: hit.point.x, y: hit.point.y };
      stops[i].push({ t: hit.t, node });
    }
  }

  // Walls that cross each other.
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const point = segmentIntersection(walls[i], walls[j]);
      if (!point) continue;
      const node = nodeAt(point);
      for (const index of [i, j]) {
        if (stops[index].some((stop) => stop.node === node)) continue;
        stops[index].push({ t: nearestPointOnSegment(point, walls[index]).t, node });
      }
    }
  }

  const edges = new Map<string, string[]>();
  stops.forEach((list, i) => {
    list.sort((a, b) => a.t - b.t);
    for (let k = 1; k < list.length; k++) {
      const a = list[k - 1].node;
      const b = list[k].node;
      if (a === b) continue;
      const key = edgeKey(a, b);
      const owners = edges.get(key);
      if (owners) {
        if (!owners.includes(walls[i].id)) owners.push(walls[i].id);
        continue;
      }
      edges.set(key, [walls[i].id]);
      nodes[a].neighbors.push(b);
      nodes[b].neighbors.push(a);
    }
  });

  return { nodes, edges };
}

/** Drop walls that lead nowhere; they never bound a room. */
function pruneDeadEnds(nodes: Node[]): void {
  const queue = nodes.flatMap((node, i) => (node.neighbors.length === 1 ? [i] : []));
  while (queue.length) {
    const index = queue.pop()!;
    const [next] = nodes[index].neighbors;
    if (next === undefined) continue;
    nodes[index].neighbors = [];
    nodes[next].neighbors = nodes[next].neighbors.filter((n) => n !== index);
    if (nodes[next].neighbors.length === 1) queue.push(next);
  }
}

export function signedArea(points: Point[]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length];
    area += points[i].x * next.y - next.x * points[i].y;
  }
  return area / 2;
}

/** Remove vertices that sit on a straight run. */
function withoutCollinear(points: Point[]): Point[] {
  const kept = points.filter((point, i) => {
    const before = vec.sub(point, points[(i - 1 + points.length) % points.length]);
    const after = vec.sub(points[(i + 1) % points.length], point);
    const scale = vec.length(before) * vec.length(after);
    return scale > 0 && Math.abs(vec.cross(before, after)) / scale > 1e-4;
  });
  return kept.length >= 3 ? kept : points;
}

/**
 * Detect the enclosed rooms formed by a set of walls, smallest first.
 *
 * Every directed edge of the wall graph belongs to exactly one face. Walking
 * them this way leaves the interior ones with a positive signed area and the
 * outside of each building with a negative one.
 */
export function detectRooms(walls: RoomWall[]): DetectedRoom[] {
  if (walls.length < 2) return [];
  const { nodes, edges } = buildGraph(walls);
  pruneDeadEnds(nodes);

  for (const node of nodes) {
    const angleTo = (index: number) => vec.angle(vec.sub(nodes[index].position, node.position));
    node.neighbors.sort((a, b) => angleTo(a) - angleTo(b));
  }

  const visited = new Set<string>();
  const rooms: DetectedRoom[] = [];

  nodes.forEach((node, from) => {
    for (const to of node.neighbors) {
      if (visited.has(`${from}>${to}`)) continue;

      const face: number[] = [];
      let previous = from;
      let current = to;
      while (!visited.has(`${previous}>${current}`)) {
        visited.add(`${previous}>${current}`);
        face.push(previous);
        const { neighbors } = nodes[current];
        const back = neighbors.indexOf(previous);
        const next = neighbors[(back - 1 + neighbors.length) % neighbors.length];
        previous = current;
        current = next;
      }
      if (face.length < 3) continue;

      const outline = face.map((index) => nodes[index].position);
      const area = signedArea(outline);
      if (area < MIN_FACE_AREA) continue;

      const wallIds = new Set<string>();
      face.forEach((index, i) => {
        edges.get(edgeKey(index, face[(i + 1) % face.length]))?.forEach((id) => wallIds.add(id));
      });
      rooms.push({
        wallIds: [...wallIds],
        polygon: withoutCollinear(outline).map((point) => ({ ...point })),
        area,
      });
    }
  });

  return rooms.sort((a, b) => a.area - b.area);
}
