import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import { Button } from '@/components/ui/Button';
import type { WorkflowGraph, WorkflowGraphEdge, WorkflowGraphNode } from '@/types/workflow';
import {
  NODE_REGISTRY,
  addNodeActions,
  getDefaultOutputForClassType,
} from '@/features/workflow/nodeDefaults';
import type { CheckpointChoices } from '@/features/workflow/workflowCheckpoints';
import {
  nodeOutputs,
  planWorkflowConnection,
  workflowNodeNames,
} from '@/features/workflow/workflowConnections';
import type { WorkflowLoraOption } from '@/features/workflow/workflowLoras';
import { cn } from '@/utils/cn';
import { formatCount } from '@/utils/formatUtils';
import { fieldClass } from '@/components/ui/field';
import { NodeLinkFields, NodeValueFields } from './WorkflowNodeInspector';

/**
 * The node types the toolbar can add, named the way the graph names them.
 * One select and one Add button replace a row of nine "Add X node" buttons
 * that wrapped over three lines.
 */
const NODE_TYPE_OPTIONS = addNodeActions.map((action) => ({
  classType: action.classType,
  label: NODE_REGISTRY[action.classType]?.label ?? action.classType,
}));

const NODE_WIDTH = 180;
const NODE_HEIGHT = 86;
/** Minimum drawing surface; it grows to fit nodes placed beyond it. */
const CANVAS_MIN_WIDTH = 980;
const CANVAS_MIN_HEIGHT = 640;
const CANVAS_EDGE_PADDING = 80;

export const GRAPH_ZOOM_MIN = 0.5;
export const GRAPH_ZOOM_MAX = 2;
const GRAPH_ZOOM_STEP = 0.1;
/** Pan/zoom is reported once the user stops scrolling or zooming for this long. */
export const VIEWPORT_SETTLE_MS = 250;

type GraphViewport = NonNullable<WorkflowGraph['viewport']>;

export function clampGraphZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.round(Math.min(GRAPH_ZOOM_MAX, Math.max(GRAPH_ZOOM_MIN, zoom)) * 100) / 100;
}

function sameViewport(a: GraphViewport | null | undefined, b: GraphViewport): boolean {
  return Boolean(a) && a!.x === b.x && a!.y === b.y && a!.zoom === b.zoom;
}

type GraphSelection = { type: 'node' | 'edge'; id: string };

/** Start connection: the node and the output being wired. */
type PendingConnection = { nodeId: string; output: string };

/** The result of the last wiring attempt, kept until the user moves on. */
type ConnectionNotice = { tone: 'status' | 'alert'; text: string; nodeId: string };

const NO_CHECKPOINT_CHOICES: CheckpointChoices = { installed: [], server: [] };

/** Vertical gap between handles of links that join the same two nodes. */
const PARALLEL_HANDLE_GAP = 28;

interface WorkflowGraphEditorProps {
  graph: WorkflowGraph;
  onMoveNode: (nodeId: string, position: { x: number; y: number }) => void;
  onAddNode: (classType: string) => void;
  onConnectNodes: (edge: Omit<WorkflowGraphEdge, 'id'>) => void;
  onDeleteSelection: (selection: GraphSelection) => void;
  /** #43: installed-LoRA options for the LoRA Loader node inspector. */
  loraOptions?: WorkflowLoraOption[];
  /** Writes a literal node input (prompt text, checkpoint, sampler values, size, LoRA...). */
  onUpdateNodeInput?: (nodeId: string, inputName: string, value: string | number) => void;
  /** Removes the link into one node input (the Links section's Not connected). */
  onDisconnectInput?: (nodeId: string, inputName: string) => void;
  /** The Model Loader's checkpoint choices: installed records and the ComfyUI server's names. */
  checkpointChoices?: CheckpointChoices;
  /** One sentence on what the ComfyUI server list holds. */
  serverCheckpointNote?: string;
  /** Reads the ComfyUI server's checkpoint list again. */
  onRefreshServerCheckpoints?: () => void;
  /**
   * Called with the graph pan (scroll offset, in screen pixels) and zoom once
   * a pan or zoom gesture settles, and on unmount if one is still settling.
   * The editor saves nothing itself: the host keeps the value (the workbench
   * writes it to the workflow record's graph.viewport in the store), and the
   * editor restores graph.viewport on mount.
   */
  onViewportChange?: (viewport: GraphViewport) => void;
}

interface DragState {
  nodeId: string;
  cleanup: () => void;
}

function getEdgePath(
  edge: WorkflowGraphEdge,
  graph: WorkflowGraph,
  previewPositions: Record<string, WorkflowGraphNode['position']>
) {
  const source = graph.nodes[edge.sourceNodeId];
  const target = graph.nodes[edge.targetNodeId];
  if (!source || !target) return '';

  const sourcePosition = previewPositions[source.id] ?? source.position;
  const targetPosition = previewPositions[target.id] ?? target.position;
  const sourceX = sourcePosition.x + NODE_WIDTH;
  const sourceY = sourcePosition.y + NODE_HEIGHT / 2;
  const targetX = targetPosition.x;
  const targetY = targetPosition.y + NODE_HEIGHT / 2;
  const curveOffset = Math.max(72, Math.abs(targetX - sourceX) / 2);

  return `M ${sourceX} ${sourceY} C ${sourceX + curveOffset} ${sourceY}, ${targetX - curveOffset} ${targetY}, ${targetX} ${targetY}`;
}

export function WorkflowGraphEditor({
  graph,
  onMoveNode,
  onAddNode,
  onConnectNodes,
  onDeleteSelection,
  loraOptions = [],
  onUpdateNodeInput,
  onDisconnectInput,
  checkpointChoices = NO_CHECKPOINT_CHOICES,
  serverCheckpointNote,
  onRefreshServerCheckpoints,
  onViewportChange,
}: WorkflowGraphEditorProps) {
  const [selection, setSelection] = useState<GraphSelection | null>(null);
  const [connection, setConnection] = useState<PendingConnection | null>(null);
  const [outputChoice, setOutputChoice] = useState<PendingConnection | null>(null);
  const [notice, setNotice] = useState<ConnectionNotice | null>(null);
  const outputSelectId = useId();
  const [nodeTypeToAdd, setNodeTypeToAdd] = useState(NODE_TYPE_OPTIONS[0]?.classType ?? '');
  const nodeTypeSelectId = useId();
  const [previewPositions, setPreviewPositions] = useState<Record<string, WorkflowGraphNode['position']>>({});
  const dragRef = useRef<DragState | null>(null);
  const nodes = useMemo(() => Object.values(graph.nodes), [graph.nodes]);
  const names = useMemo(() => workflowNodeNames(graph), [graph]);

  // ---- Viewport (pan = scroll offset, zoom = canvas scale) ----------------
  const [initialViewport] = useState<GraphViewport | null>(() => graph.viewport ?? null);
  const [zoom, setZoom] = useState(() => clampGraphZoom(graph.viewport?.zoom ?? 1));
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoom);
  const lastSavedRef = useRef<GraphViewport | null>(initialViewport);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zoomAnchorRef = useRef<{ x: number; y: number } | null>(null);
  // Last known scroll offset. Read on save instead of the element, so the
  // unmount flush works after React has already detached the DOM ref.
  const scrollPositionRef = useRef({ x: initialViewport?.x ?? 0, y: initialViewport?.y ?? 0 });
  const onViewportChangeRef = useRef(onViewportChange);
  useEffect(() => {
    onViewportChangeRef.current = onViewportChange;
  });

  const canvasSize = useMemo(() => {
    let width = CANVAS_MIN_WIDTH;
    let height = CANVAS_MIN_HEIGHT;
    for (const node of nodes) {
      width = Math.max(width, node.position.x + (node.size?.width ?? NODE_WIDTH) + CANVAS_EDGE_PADDING);
      height = Math.max(height, node.position.y + (node.size?.height ?? NODE_HEIGHT) + CANVAS_EDGE_PADDING);
    }
    return { width, height };
  }, [nodes]);

  const saveViewportNow = useCallback(() => {
    if (settleTimerRef.current !== null) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    const save = onViewportChangeRef.current;
    if (!save) return;
    const next: GraphViewport = {
      x: Math.round(scrollPositionRef.current.x),
      y: Math.round(scrollPositionRef.current.y),
      zoom: zoomRef.current,
    };
    if (sameViewport(lastSavedRef.current, next)) return;
    lastSavedRef.current = next;
    save(next);
  }, []);

  const scheduleViewportSave = useCallback(() => {
    if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(saveViewportNow, VIEWPORT_SETTLE_MS);
  }, [saveViewportNow]);

  const setScrollPosition = useCallback((x: number, y: number) => {
    const element = scrollRef.current;
    if (element) {
      element.scrollLeft = x;
      element.scrollTop = y;
    }
    scrollPositionRef.current = { x, y };
  }, []);

  const handleScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    scrollPositionRef.current = { x: element.scrollLeft, y: element.scrollTop };
    scheduleViewportSave();
  }, [scheduleViewportSave]);

  // Restore the pan from graph.viewport once the scaled canvas has its size.
  useLayoutEffect(() => {
    if (!initialViewport) return;
    setScrollPosition(initialViewport.x, initialViewport.y);
  }, [initialViewport, setScrollPosition]);

  // A gesture still settling is reported when the editor goes away (tab or
  // workflow switch) instead of being dropped with its timer.
  useEffect(
    () => () => {
      if (settleTimerRef.current !== null) saveViewportNow();
    },
    [saveViewportNow],
  );

  const applyZoom = useCallback(
    (requested: number) => {
      const next = clampGraphZoom(requested);
      const element = scrollRef.current;
      if (next === zoomRef.current) return;
      if (element) {
        // Keep the point at the centre of the view under the centre after zooming.
        zoomAnchorRef.current = {
          x: (element.scrollLeft + element.clientWidth / 2) / zoomRef.current,
          y: (element.scrollTop + element.clientHeight / 2) / zoomRef.current,
        };
      }
      zoomRef.current = next;
      setZoom(next);
      scheduleViewportSave();
    },
    [scheduleViewportSave],
  );

  useLayoutEffect(() => {
    const element = scrollRef.current;
    const anchor = zoomAnchorRef.current;
    if (!element || !anchor) return;
    zoomAnchorRef.current = null;
    setScrollPosition(
      Math.max(0, anchor.x * zoom - element.clientWidth / 2),
      Math.max(0, anchor.y * zoom - element.clientHeight / 2),
    );
  }, [zoom, setScrollPosition]);

  const resetView = useCallback(() => {
    zoomAnchorRef.current = null;
    zoomRef.current = 1;
    setZoom(1);
    setScrollPosition(0, 0);
    scheduleViewportSave();
  }, [scheduleViewportSave, setScrollPosition]);

  // Ctrl/Cmd + wheel zooms (the plain wheel keeps scrolling). Native listener:
  // React registers wheel as passive, so it could not cancel the page zoom.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      applyZoom(zoomRef.current + (event.deltaY < 0 ? GRAPH_ZOOM_STEP : -GRAPH_ZOOM_STEP));
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [applyZoom]);
  const selectedNode = selection?.type === 'node' ? graph.nodes[selection.id] : null;
  const selectedEdge =
    selection?.type === 'edge' ? graph.edges.find((edge) => edge.id === selection.id) : null;
  const connectionDescription = graph.edges
    .map((edge) =>
      graph.nodes[edge.sourceNodeId] && graph.nodes[edge.targetNodeId]
        ? `${describeEdge(edge, names)} connects`
        : null,
    )
    .filter(Boolean)
    .join('. ');

  /** Links that join the same two nodes get their handles drawn apart. */
  const handleOffsets = useMemo(() => {
    const groups = new Map<string, string[]>();
    for (const edge of graph.edges) {
      const key = `${edge.sourceNodeId}\u0000${edge.targetNodeId}`;
      groups.set(key, [...(groups.get(key) ?? []), edge.id]);
    }
    const offsets: Record<string, number> = {};
    for (const ids of groups.values()) {
      ids.forEach((id, index) => {
        offsets[id] = (index - (ids.length - 1) / 2) * PARALLEL_HANDLE_GAP;
      });
    }
    return offsets;
  }, [graph.edges]);

  /** The output Start connection wires from: the chosen one, else the node's usual one. */
  function connectionOutputFor(node: WorkflowGraphNode): string | null {
    const outputs = nodeOutputs(graph, node.id);
    if (outputs.length === 0) return null;
    if (outputChoice?.nodeId === node.id && outputs.includes(outputChoice.output)) return outputChoice.output;
    const usual = getDefaultOutputForClassType(node.classType);
    return outputs.includes(usual) ? usual : outputs[0];
  }

  function selectNode(node: WorkflowGraphNode) {
    if (connection && connection.nodeId !== node.id) {
      const plan = planWorkflowConnection(graph, connection.nodeId, connection.output, node.id);
      const source = `${names[connection.nodeId] ?? connection.nodeId} ${connection.output}`;
      if (plan.ok) {
        onConnectNodes(plan.edge);
        setNotice({
          tone: 'status',
          text: `Connected ${source} to ${names[node.id]} ${plan.edge.targetInput}.`,
          nodeId: node.id,
        });
      } else {
        setNotice({ tone: 'alert', text: plan.message, nodeId: node.id });
      }
      setConnection(null);
    } else if (!connection && notice && notice.nodeId !== node.id) {
      setNotice(null);
    }

    setSelection({ type: 'node', id: node.id });
  }

  function startConnection(node: WorkflowGraphNode) {
    const output = connectionOutputFor(node);
    if (!output) return;
    setNotice(null);
    setConnection({ nodeId: node.id, output });
  }

  function cancelConnection() {
    setConnection(null);
  }

  // While a connection is started, Escape drops it wherever focus is.
  const connecting = connection !== null;
  useEffect(() => {
    if (!connecting) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setConnection(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [connecting]);

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, node: WorkflowGraphNode) {
    if (event.button !== 0) return;
    selectNode(node);

    const renderedPosition = previewPositions[node.id] ?? node.position;
    const pointerStart = { x: event.clientX, y: event.clientY };
    // Pointer travel is in screen pixels; node positions are in graph units.
    const scale = zoomRef.current;
    const calculatePosition = (pointerEvent: PointerEvent) => ({
      x: Math.round(renderedPosition.x + (pointerEvent.clientX - pointerStart.x) / scale),
      y: Math.round(renderedPosition.y + (pointerEvent.clientY - pointerStart.y) / scale),
    });
    const handlePointerMove = (pointerEvent: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      setPreviewPositions((positions) => ({
        ...positions,
        [drag.nodeId]: calculatePosition(pointerEvent),
      }));
    };
    const handlePointerUp = (pointerEvent: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const nextPosition = calculatePosition(pointerEvent);

      setPreviewPositions((positions) => ({
        ...positions,
        [drag.nodeId]: nextPosition,
      }));
      onMoveNode(drag.nodeId, nextPosition);
      drag.cleanup();
      dragRef.current = null;
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    dragRef.current = {
      nodeId: node.id,
      cleanup,
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  }

  function handleNodeKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, node: WorkflowGraphNode) {
    const step = event.shiftKey ? 64 : 16;
    const movement: Record<string, { x: number; y: number }> = {
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
    };
    const delta = movement[event.key];
    if (!delta) {
      return;
    }

    event.preventDefault();
    selectNode(node);
    const currentPosition = previewPositions[node.id] ?? node.position;
    const nextPosition = {
      x: currentPosition.x + delta.x,
      y: currentPosition.y + delta.y,
    };
    setPreviewPositions((positions) => ({
      ...positions,
      [node.id]: nextPosition,
    }));
    onMoveNode(node.id, nextPosition);
  }

  function deleteSelection() {
    if (!selection) return;

    onDeleteSelection(selection);
    if (selection.type === 'node' && connection?.nodeId === selection.id) {
      setConnection(null);
    }
    setSelection(null);
  }

  const selectedOutputs = selectedNode ? nodeOutputs(graph, selectedNode.id) : [];
  const selectedOutput = selectedNode ? connectionOutputFor(selectedNode) : null;

  return (
    // A labelled <section> is a region landmark by itself.
    <section
      aria-label="Workflow graph editor"
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-canvas"
    >
      {/* One row: add a node on the left, the view on the right. The actions
          that need a selection (connect, delete) live with the selection in
          the inspector under the graph, so they are only drawn when they can
          act. */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2">
        <div className="flex items-center gap-2">
          <label htmlFor={nodeTypeSelectId} className="mono-label text-text-muted">
            Node type
          </label>
          <select
            id={nodeTypeSelectId}
            value={nodeTypeToAdd}
            onChange={(event) => setNodeTypeToAdd(event.target.value)}
            className={fieldClass('compact')}
          >
            {NODE_TYPE_OPTIONS.map((option) => (
              <option key={option.classType} value={option.classType}>
                {option.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={!nodeTypeToAdd}
            onClick={() => onAddNode(nodeTypeToAdd)}
          >
            Add node
          </Button>
        </div>

        <div role="group" aria-label="Graph zoom" className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Zoom out"
            onClick={() => applyZoom(zoom - GRAPH_ZOOM_STEP)}
            disabled={zoom <= GRAPH_ZOOM_MIN}
          >
            Out
          </Button>
          <output aria-live="polite" aria-label="Graph zoom level" className="w-12 text-center data-mono text-text-primary">
            {Math.round(zoom * 100)}%
          </output>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Zoom in"
            onClick={() => applyZoom(zoom + GRAPH_ZOOM_STEP)}
            disabled={zoom >= GRAPH_ZOOM_MAX}
          >
            In
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-label="Reset graph view"
            title="Reset zoom and scroll"
            onClick={resetView}
          >
            Reset
          </Button>
        </div>
      </div>

      <div
        ref={scrollRef}
        data-testid="workflow-graph-viewport"
        onScroll={handleScroll}
        className="relative min-h-[520px] flex-1 overflow-auto"
      >
        <div
          className="relative"
          style={{ width: `${canvasSize.width * zoom}px`, height: `${canvasSize.height * zoom}px` }}
        >
        <div
          data-testid="workflow-graph-canvas"
          className="absolute left-0 top-0 origin-top-left"
          style={{
            width: `${canvasSize.width}px`,
            height: `${canvasSize.height}px`,
            transform: zoom === 1 ? undefined : `scale(${zoom})`,
          }}
        >
          <svg
            className="absolute inset-0 h-full w-full"
            aria-label={`Workflow graph with ${formatCount(nodes.length, 'node')} and ${formatCount(graph.edges.length, 'connection')}`}
          >
            <title>Workflow graph editor</title>
            <desc>{connectionDescription || 'No workflow connections.'}</desc>
            {graph.edges.map((edge) => {
              const isSelected = selection?.type === 'edge' && selection.id === edge.id;
              const path = getEdgePath(edge, graph, previewPositions);
              if (!path) return null;

              return (
                <path
                  key={edge.id}
                  data-testid={`workflow-edge-${edge.id}`}
                  d={path}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={isSelected ? 3 : 2}
                  className={isSelected ? 'text-accent-primary' : 'text-border-hover'}
                />
              );
            })}
          </svg>

          {/* The handle at each connection's midpoint selects that connection,
              so it can be inspected or deleted. It names what it is. */}
          {graph.edges.map((edge) => {
            const source = graph.nodes[edge.sourceNodeId];
            const target = graph.nodes[edge.targetNodeId];
            if (!source || !target) return null;
            const sourcePosition = previewPositions[source.id] ?? source.position;
            const targetPosition = previewPositions[target.id] ?? target.position;
            const isSelected = selection?.type === 'edge' && selection.id === edge.id;

            return (
              <button
                key={edge.id}
                type="button"
                aria-label={`${describeEdge(edge, names)} link`}
                onClick={() => setSelection({ type: 'edge', id: edge.id })}
                className={cn(
                  'mono-label absolute flex h-6 -translate-x-1/2 -translate-y-1/2 items-center rounded-md border bg-surface px-2 transition',
                  isSelected
                    ? 'border-accent-primary-border text-accent-primary'
                    : 'border-border text-text-muted hover:border-border-hover hover:text-text-primary',
                )}
                style={{
                  left: `${(sourcePosition.x + targetPosition.x + NODE_WIDTH) / 2}px`,
                  top: `${(sourcePosition.y + targetPosition.y + NODE_HEIGHT) / 2 + (handleOffsets[edge.id] ?? 0)}px`,
                }}
              >
                {edge.sourceOutput}
              </button>
            );
          })}

          {nodes.map((node) => {
            const isSelected = selection?.type === 'node' && selection.id === node.id;
            const isConnectionSource = connection?.nodeId === node.id;
            const position = previewPositions[node.id] ?? node.position;

            return (
              <button
                key={node.id}
                type="button"
                aria-label={`${names[node.id]} node`}
                onClick={() => selectNode(node)}
                onKeyDown={(event) => handleNodeKeyDown(event, node)}
                onPointerDown={(event) => startDrag(event, node)}
                className={cn(
                  'absolute flex flex-col items-start rounded-md border bg-surface px-3 py-3 text-left shadow-sm transition',
                  isSelected
                    ? 'border-accent-primary-border text-accent-primary'
                    : 'border-border text-text-primary',
                  isConnectionSource && 'ring-2 ring-accent-primary/35'
                )}
                style={{
                  left: `${position.x}px`,
                  top: `${position.y}px`,
                  width: `${node.size?.width ?? NODE_WIDTH}px`,
                  minHeight: `${node.size?.height ?? NODE_HEIGHT}px`,
                }}
              >
                <span className="w-full truncate type-section" title={names[node.id]}>
                  {names[node.id]}
                </span>
                <span className="mt-2 mono-label text-text-muted">
                  {formatCount(Object.keys(node.inputs).length, 'input')}
                </span>
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* The inspector scrolls on its own so a node with many fields never
          pushes the graph out of view. */}
      <aside className="max-h-80 overflow-y-auto border-t border-border bg-surface px-4 py-3">
        {notice ? (
          <p role={notice.tone} className="mb-2 type-caption">
            <span className={notice.tone === 'alert' ? 'text-status-error' : 'text-text-primary'}>{notice.text}</span>
          </p>
        ) : null}
        {selectedNode ? (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="truncate type-section" title={names[selectedNode.id]}>
                  {names[selectedNode.id]}
                </h3>
                <p className="mt-1 data-mono text-text-muted">{selectedNode.classType}</p>
                <p className="mt-1 flex items-baseline gap-2">
                  <span className="mono-label text-text-muted">Position</span>
                  <span className="data-mono text-text-body">
                    {selectedNode.position.x}, {selectedNode.position.y}
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {selectedOutputs.length > 1 && selectedOutput ? (
                  <>
                    <label htmlFor={outputSelectId} className="mono-label text-text-muted">
                      Output
                    </label>
                    <select
                      id={outputSelectId}
                      aria-label="Output to connect"
                      value={selectedOutput}
                      onChange={(event) => setOutputChoice({ nodeId: selectedNode.id, output: event.target.value })}
                      className={fieldClass('compact', 'data-mono')}
                    >
                      {selectedOutputs.map((output) => (
                        <option key={output} value={output}>
                          {output}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
                {selectedOutput ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    aria-label="Start connection from selected node"
                    onClick={() => startConnection(selectedNode)}
                  >
                    Start connection
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" size="xs" aria-label="Delete selection" onClick={deleteSelection}>
                  Delete
                </Button>
              </div>
            </div>
            {connection ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="type-caption">
                  Select the node to connect {names[connection.nodeId] ?? connection.nodeId} {connection.output} to.
                </p>
                <Button type="button" variant="ghost" size="xs" onClick={cancelConnection}>
                  Cancel connection
                </Button>
              </div>
            ) : null}
            <NodeValueFields
              node={selectedNode}
              onUpdateNodeInput={onUpdateNodeInput}
              loraOptions={loraOptions}
              checkpointChoices={checkpointChoices}
              serverCheckpointNote={serverCheckpointNote}
              onRefreshServerCheckpoints={onRefreshServerCheckpoints}
            />
            <NodeLinkFields
              graph={graph}
              node={selectedNode}
              onConnectNodes={onConnectNodes}
              onDisconnectInput={onDisconnectInput}
            />
          </div>
        ) : selectedEdge ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="type-section">Selected Link</h3>
              <p className="mt-1 data-mono text-text-muted">{describeEdge(selectedEdge, names)}</p>
            </div>
            <Button type="button" variant="ghost" size="xs" aria-label="Delete selection" onClick={deleteSelection}>
              Delete
            </Button>
          </div>
        ) : (
          <p className="type-caption">Select a node or link to connect, delete or inspect it.</p>
        )}
      </aside>
    </section>
  );
}

/** "Model Loader CLIP to Prompt Encode clip": both ends by name, output and input. */
function describeEdge(edge: WorkflowGraphEdge, names: Record<string, string>): string {
  const source = names[edge.sourceNodeId] ?? edge.sourceNodeId;
  const target = names[edge.targetNodeId] ?? edge.targetNodeId;
  return `${source} ${edge.sourceOutput} to ${target} ${edge.targetInput}`;
}
