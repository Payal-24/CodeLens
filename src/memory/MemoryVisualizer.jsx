import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import './MemoryVisualizer.css';

export const SAMPLE_PRESETS = [
  {
    id: 'basic',
    name: '1. Basic Variables',
    code: `// Test 1: Basic Variables
int a = 10;
int b = 20;
int c = a + b;
a = 50;`,
  },
  {
    id: 'array-create',
    name: '2. Array Creation',
    code: `// Test 2: Array Creation (Stack Reference -> Heap Block)
int[] arr = {10, 20, 30};`,
  },
  {
    id: 'array-mod',
    name: '3. Array Modification',
    code: `// Test 3: Array Modification
int[] arr = {10, 20, 30};
arr[1] = 50;`,
  },
  {
    id: 'loop',
    name: '4. Loops & Timeline',
    code: `// Test 4: Loops & Accumulator
int sum = 0;
for (int i = 0; i < 3; i++) {
    sum = sum + i;
}`,
  },
  {
    id: 'scope',
    name: '5. Variable Scope',
    code: `// Test 5: Variable Block Scoping
int x = 10;
if (x > 5) {
    int y = 20;
    int z = x + y;
}
int w = x * 2;`,
  },
  {
    id: 'multi-ref',
    name: '6. Multiple References',
    code: `// Test 6: Multiple References to Same Heap Array
int[] arr1 = {10, 20, 30};
int[] arr2 = arr1;
arr2[0] = 99;`,
  },
  {
    id: 'recursion',
    name: '7. Recursion (Stack Frames)',
    code: `// Test 7: Recursion & Stack Unwinding
public class Main {
    public static int factorial(int n) {
        if (n <= 1) {
            return 1;
        }
        return n * factorial(n - 1);
    }
    public static void main(String[] args) {
        int res = factorial(3);
        System.out.println(res);
    }
}`,
  },
];

const EMPTY_ARRAY = [];

export default function MemoryVisualizer({
  snapshot,
  currentStep = 0,
  totalSteps = 0,
  onSelectPreset,
}) {
  const [viewFilter, setViewFilter] = useState('all'); // 'all' | 'stack' | 'heap'
  const [highlightChanges, setHighlightChanges] = useState(true);
  const [hoveredRef, setHoveredRef] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null); // { type, data }
  const [connectors, setConnectors] = useState([]);

  const containerRef = useRef(null);

  const memoryState = snapshot?.memoryState || null;
  const stack = memoryState?.stack || EMPTY_ARRAY;
  const heap = memoryState?.heap || EMPTY_ARRAY;
  const activeFrameId = memoryState?.activeFrameId || null;
  const lastEvent = memoryState?.lastEvent || null;
  const sequence = snapshot?.sequence ?? currentStep;

  // Auto-select latest updated item when snapshot step changes
  useEffect(() => {
    if (!lastEvent) {
      setSelectedItem(null);
      return;
    }
    const details = lastEvent.details || {};
    if (details.heapRef) {
      const heapObj = heap.find((h) => h.objectId === details.heapRef);
      if (heapObj) {
        setSelectedItem({ type: 'heap', data: heapObj });
        return;
      }
    }
    if (details.name) {
      const frame = stack.find((f) => f.frameId === details.frameId) || stack[stack.length - 1];
      const variable = frame?.variables.find((v) => v.name === details.name);
      if (variable) {
        setSelectedItem({ type: 'variable', data: variable, frame });
      }
    }
  }, [sequence]);

  // Compute dynamic SVG connector lines safely without causing infinite re-renders
  useLayoutEffect(() => {
    if (viewFilter !== 'all' || !containerRef.current || stack.length === 0) {
      setConnectors((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const container = containerRef.current;
    const containerRect = container.getBoundingClientRect();
    const newConnectors = [];

    stack.forEach((frame) => {
      frame.variables.forEach((v) => {
        if (v.isReference && v.heapRef && v.status !== 'out_of_scope') {
          const pillEl = container.querySelector(`[data-var-ref="${v.id}"]`);
          const heapEl = container.querySelector(`[data-heap-id="${v.heapRef}"]`);

          if (pillEl && heapEl) {
            const pillRect = pillEl.getBoundingClientRect();
            const heapRect = heapEl.getBoundingClientRect();

            const x1 = pillRect.right - containerRect.left;
            const y1 = pillRect.top + pillRect.height / 2 - containerRect.top;
            const x2 = heapRect.left - containerRect.left;
            const y2 = heapRect.top + 26 - containerRect.top;

            if (x2 > x1 + 20) {
              const dx = x2 - x1;
              const pathData = `M ${x1} ${y1} C ${x1 + dx * 0.45} ${y1}, ${x2 - dx * 0.45} ${y2}, ${x2} ${y2}`;
              newConnectors.push({
                id: `${v.id}->${v.heapRef}`,
                heapRef: v.heapRef,
                varId: v.id,
                pathData,
              });
            }
          }
        }
      });
    });

    setConnectors((prev) => {
      if (prev.length === 0 && newConnectors.length === 0) return prev;
      if (prev.length === newConnectors.length && prev.every((c, i) => c.pathData === newConnectors[i]?.pathData)) {
        return prev;
      }
      return newConnectors;
    });
  }, [sequence, viewFilter, currentStep]);

  // Re-calculate connectors on window resize
  useEffect(() => {
    function handleResize() {
      if (viewFilter === 'all' && containerRef.current && stack.length > 0) {
        const container = containerRef.current;
        const containerRect = container.getBoundingClientRect();
        const newConnectors = [];
        stack.forEach((frame) => {
          frame.variables.forEach((v) => {
            if (v.isReference && v.heapRef && v.status !== 'out_of_scope') {
              const pillEl = container.querySelector(`[data-var-ref="${v.id}"]`);
              const heapEl = container.querySelector(`[data-heap-id="${v.heapRef}"]`);
              if (pillEl && heapEl) {
                const pillRect = pillEl.getBoundingClientRect();
                const heapRect = heapEl.getBoundingClientRect();
                const x1 = pillRect.right - containerRect.left;
                const y1 = pillRect.top + pillRect.height / 2 - containerRect.top;
                const x2 = heapRect.left - containerRect.left;
                const y2 = heapRect.top + 26 - containerRect.top;
                if (x2 > x1 + 20) {
                  const dx = x2 - x1;
                  newConnectors.push({
                    id: `${v.id}->${v.heapRef}`,
                    heapRef: v.heapRef,
                    varId: v.id,
                    pathData: `M ${x1} ${y1} C ${x1 + dx * 0.45} ${y1}, ${x2 - dx * 0.45} ${y2}, ${x2} ${y2}`,
                  });
                }
              }
            }
          });
        });
        setConnectors(newConnectors);
      }
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [viewFilter, sequence]);

  // Generate educational explanation & concept tips
  function getExplanationMeta() {
    if (!snapshot || currentStep === 0) {
      return {
        icon: '◈',
        kicker: 'READY TO TRACE',
        text: 'Click "▶ Run visualization" or "Next step →" to watch Stack and Heap memory update.',
        tip: 'Java allocates local variables and method call frames on the Stack, while arrays and objects live on the Heap.',
      };
    }

    const event = snapshot.event;
    const details = snapshot.details || {};

    if (event === 'VARIABLE_CREATED') {
      return {
        icon: '＋',
        kicker: 'VARIABLE DECLARATION',
        text: `A new variable '${details.name}' (${details.type || 'int'}) was allocated in the stack frame. Initialized to ${details.value}.`,
        tip: 'Stack variables are fast and automatically cleaned up when their enclosing method or block scope completes.',
      };
    }
    if (event === 'VARIABLE_UPDATED') {
      return {
        icon: '✎',
        kicker: 'VARIABLE UPDATE',
        text: `Variable '${details.name}' updated its value from ${details.before} to ${details.value}. Its stack address remains unchanged.`,
        tip: 'Primitive values in Java are stored directly inside their stack memory slot.',
      };
    }
    if (event === 'ARRAY_CREATED') {
      return {
        icon: '▦',
        kicker: 'HEAP ALLOCATION',
        text: `Created new array on the Heap (${details.heapRef}) with ${details.length} slots. Variable '${details.name}' on the Stack stores a reference address pointing to it.`,
        tip: 'In Java, all arrays and objects are stored on the Heap. The variable itself only holds an address pointer.',
      };
    }
    if (event === 'ARRAY_ELEMENT_UPDATED') {
      return {
        icon: '⟳',
        kicker: 'HEAP MUTATION',
        text: `Index [${details.index}] of heap array ${details.heapRef} changed from ${details.before} to ${details.value}. Stack variables were not modified.`,
        tip: 'Modifying an array mutates the object on the Heap. All variables referencing this array observe the change.',
      };
    }
    if (event === 'REFERENCE_CREATED') {
      return {
        icon: '⮂',
        kicker: 'REFERENCE ASSIGNMENT',
        text: `Variable '${details.name}' was assigned reference '${details.heapRef}'. Both '${details.sourceName}' and '${details.name}' now point to the exact same heap memory block.`,
        tip: 'Java passes references by value. Assigning an array variable copies the memory reference, not the array contents.',
      };
    }
    if (event === 'METHOD_CALLED') {
      return {
        icon: '▲',
        kicker: 'STACK FRAME PUSH',
        text: `Invoked method '${details.methodName}()' at call depth ${details.callDepth}. A new stack frame was pushed with its parameters.`,
        tip: 'Each method invocation gets an isolated execution frame on the call stack.',
      };
    }
    if (event === 'METHOD_RETURNED') {
      return {
        icon: '▼',
        kicker: 'STACK FRAME POP',
        text: `Method '${details.methodName}()' returned ${details.returnValue !== undefined ? details.returnValue : 'void'}. Its stack frame was deallocated.`,
        tip: 'When a method returns, its entire stack frame and local variables are freed immediately.',
      };
    }
    if (event === 'VARIABLE_OUT_OF_SCOPE') {
      return {
        icon: '✕',
        kicker: 'SCOPE EXIT',
        text: `Variable(s) ${details.names ? details.names.map((n) => `'${n}'`).join(', ') : 'local variables'} went out of scope as execution exited the block.`,
        tip: 'Block scoping restricts variable lifetime to within the enclosing curly braces { }.',
      };
    }

    return {
      icon: '◈',
      kicker: event.replaceAll('_', ' '),
      text: snapshot.explanation || 'Execution step recorded.',
      tip: 'The memory diagram reflects the exact state at this moment in the execution timeline.',
    };
  }

  const expMeta = getExplanationMeta();
  const totalVars = stack.reduce((acc, f) => acc + f.variables.length, 0);

  return (
    <div className="memory-visualizer-container" ref={containerRef}>
      {/* Preset Snippets Bar */}
      {onSelectPreset && (
        <div className="memory-presets-bar">
          <span className="memory-presets-label">⚡ Load Sample:</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="memory-preset-chip"
              onClick={() => onSelectPreset(preset.code)}
              title={`Load ${preset.name}`}
            >
              {preset.name}
            </button>
          ))}
        </div>
      )}

      {/* Toolbar & Live Memory Status */}
      <div className="memory-toolbar">
        <div className="memory-toolbar__left">
          <span className="memory-badge memory-badge--stack">
            <span className="memory-badge__dot" />
            Stack: {stack.length} frame{stack.length === 1 ? '' : 's'} ({totalVars} var{totalVars === 1 ? '' : 's'})
          </span>
          <span className="memory-badge memory-badge--heap">
            <span className="memory-badge__dot" />
            Heap: {heap.length} object{heap.length === 1 ? '' : 's'}
          </span>
          <span className="memory-badge memory-badge--step">
            Step {currentStep} / {totalSteps}
          </span>
        </div>

        <div className="memory-toolbar__right">
          <div className="memory-btn-group" role="group" aria-label="Memory view filter">
            <button
              type="button"
              className={viewFilter === 'all' ? 'is-active' : ''}
              onClick={() => setViewFilter('all')}
            >
              Stack & Heap
            </button>
            <button
              type="button"
              className={viewFilter === 'stack' ? 'is-active' : ''}
              onClick={() => setViewFilter('stack')}
            >
              Stack Only
            </button>
            <button
              type="button"
              className={viewFilter === 'heap' ? 'is-active' : ''}
              onClick={() => setViewFilter('heap')}
            >
              Heap Only
            </button>
          </div>

          <button
            type="button"
            className={`memory-toggle-btn ${highlightChanges ? 'is-active' : ''}`}
            onClick={() => setHighlightChanges((h) => !h)}
            title="Toggle highlighting of variables and objects modified in current step"
          >
            Highlight Changes
          </button>
        </div>
      </div>

      {/* Beginner-Friendly Explanation Banner */}
      <section className="memory-explanation-banner" aria-label="Current execution explanation">
        <div className="memory-explanation-icon" aria-hidden="true">
          {expMeta.icon}
        </div>
        <div className="memory-explanation-content">
          <span className="memory-explanation-kicker">{expMeta.kicker}</span>
          <p className="memory-explanation-text">{expMeta.text}</p>
          <span className="memory-explanation-tip">💡 Insight: {expMeta.tip}</span>
        </div>
      </section>

      {/* SVG Connectors Overlay (Active in Split View) */}
      {viewFilter === 'all' && connectors.length > 0 && (
        <svg className="memory-connectors-svg" aria-hidden="true">
          <defs>
            <marker
              id="memory-arrowhead"
              markerWidth="8"
              markerHeight="6"
              refX="7"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 8 3, 0 6" fill="#2dd4bf" />
            </marker>
            <marker
              id="memory-arrowhead-hover"
              markerWidth="10"
              markerHeight="8"
              refX="9"
              refY="4"
              orient="auto"
            >
              <polygon points="0 0, 10 4, 0 8" fill="#5eead4" />
            </marker>
          </defs>
          {connectors.map((conn) => {
            const isHovered = hoveredRef === conn.heapRef;
            return (
              <path
                key={conn.id}
                d={conn.pathData}
                className={`memory-connector-path ${isHovered ? 'is-hovered' : ''}`}
                markerEnd={isHovered ? 'url(#memory-arrowhead-hover)' : 'url(#memory-arrowhead)'}
              />
            );
          })}
        </svg>
      )}

      {/* Main Two-Section Canvas: Stack & Heap */}
      <div
        className={`memory-canvas ${
          viewFilter === 'stack'
            ? 'memory-canvas--stack-only'
            : viewFilter === 'heap'
            ? 'memory-canvas--heap-only'
            : ''
        }`}
      >
        {/* ================================================================ */}
        {/* SECTION A: STACK MEMORY                                         */}
        {/* ================================================================ */}
        {(viewFilter === 'all' || viewFilter === 'stack') && (
          <section className="memory-section memory-section--stack" aria-label="Stack Memory">
            <div className="memory-section__header">
              <div className="memory-section__heading">
                <h3>
                  <span>STACK MEMORY</span>
                </h3>
                <p>Stores active method calls, execution frames, and local variables.</p>
              </div>
              <span className="memory-section__count" title="Number of active stack frames">
                {stack.length}
              </span>
            </div>

            {stack.length === 0 ? (
              <div className="memory-empty-state">
                <span className="memory-empty-state__icon">STACK</span>
                <p>Ready to allocate stack frames. Click "▶ Run visualization" or "Next step →" above.</p>
              </div>
            ) : (
              <div className="stack-frames-list">
                {stack.map((frame) => {
                  const isActive = frame.frameId === activeFrameId || frame.isActive;
                  return (
                    <article
                      key={frame.frameId}
                      className={`stack-frame ${isActive ? 'is-active' : ''} ${
                        selectedItem?.type === 'frame' && selectedItem?.data?.frameId === frame.frameId
                          ? 'is-selected'
                          : ''
                      }`}
                      onClick={() => setSelectedItem({ type: 'frame', data: frame })}
                    >
                      <div className="stack-frame__header">
                        <div className="stack-frame__title">
                          <span>{frame.methodName}()</span>
                          <span className="stack-frame__depth">Depth: {frame.callDepth}</span>
                        </div>
                        <span
                          className={`stack-frame__status ${
                            isActive ? 'stack-frame__status--active' : 'stack-frame__status--caller'
                          }`}
                        >
                          {isActive ? '● Active Frame' : 'Caller Frame'}
                        </span>
                      </div>

                      <div className="stack-frame__body">
                        {frame.variables.length === 0 ? (
                          <div className="memory-empty-state" style={{ minHeight: '80px', padding: '12px' }}>
                            <small>No local variables in this frame yet.</small>
                          </div>
                        ) : (
                          frame.variables.map((variable) => {
                            const isUpdated = highlightChanges && variable.status === 'updated';
                            const isOutOfScope = variable.status === 'out_of_scope';
                            const isSelected =
                              selectedItem?.type === 'variable' &&
                              selectedItem?.data?.id === variable.id;

                            return (
                              <div
                                key={variable.id}
                                data-var-ref={variable.id}
                                className={`variable-cell ${isUpdated ? 'is-updated' : ''} ${
                                  isOutOfScope ? 'is-out-of-scope' : ''
                                } ${isSelected ? 'is-selected' : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem({ type: 'variable', data: variable, frame });
                                }}
                                onMouseEnter={() => {
                                  if (variable.isReference) setHoveredRef(variable.heapRef);
                                }}
                                onMouseLeave={() => {
                                  if (variable.isReference) setHoveredRef(null);
                                }}
                              >
                                <span className="variable-cell__name" title={variable.name}>
                                  {variable.name}
                                </span>
                                <span className="variable-cell__type">{variable.type}</span>
                                <div className="variable-cell__value">
                                  {variable.previousValue !== undefined && isUpdated && (
                                    <span className="variable-cell__value-old">
                                      {String(variable.previousValue)}
                                    </span>
                                  )}
                                  {variable.isReference ? (
                                    <button
                                      type="button"
                                      className={`variable-cell__ref-pill ${
                                        hoveredRef === variable.heapRef ? 'is-hovered' : ''
                                      }`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        const heapObj = heap.find((h) => h.objectId === variable.heapRef);
                                        if (heapObj) setSelectedItem({ type: 'heap', data: heapObj });
                                      }}
                                    >
                                      → {variable.heapRef}
                                    </button>
                                  ) : (
                                    <span>{String(variable.value)}</span>
                                  )}
                                </div>
                                <span className="variable-cell__scope-badge">
                                  {variable.status === 'out_of_scope'
                                    ? 'out of scope'
                                    : variable.scope}
                                </span>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ================================================================ */}
        {/* SECTION B: HEAP MEMORY                                          */}
        {/* ================================================================ */}
        {(viewFilter === 'all' || viewFilter === 'heap') && (
          <section className="memory-section memory-section--heap" aria-label="Heap Memory">
            <div className="memory-section__header">
              <div className="memory-section__heading">
                <h3>
                  <span>HEAP MEMORY</span>
                </h3>
                <p>Stores objects and arrays allocated during execution.</p>
              </div>
              <span className="memory-section__count" title="Number of objects on the heap">
                {heap.length}
              </span>
            </div>

            {heap.length === 0 ? (
              <div className="memory-empty-state">
                <span className="memory-empty-state__icon">HEAP</span>
                <p>No heap objects allocated yet. Create an array or object to observe dynamic memory.</p>
              </div>
            ) : (
              <div className="heap-objects-list">
                {heap.map((heapObj) => {
                  const isHovered = hoveredRef === heapObj.objectId;
                  const isSelected =
                    selectedItem?.type === 'heap' &&
                    selectedItem?.data?.objectId === heapObj.objectId;

                  return (
                    <article
                      key={heapObj.objectId}
                      data-heap-id={heapObj.objectId}
                      className={`heap-block ${isHovered ? 'is-highlighted' : ''} ${
                        isSelected ? 'is-selected' : ''
                      }`}
                      onClick={() => setSelectedItem({ type: 'heap', data: heapObj })}
                      onMouseEnter={() => setHoveredRef(heapObj.objectId)}
                      onMouseLeave={() => setHoveredRef(null)}
                    >
                      <div className="heap-block__header">
                        <div className="heap-block__id">
                          <span>{heapObj.objectId}</span>
                          <span className="heap-block__type">
                            {heapObj.dataType} ({heapObj.elements.length} slots)
                          </span>
                        </div>
                        <div className="heap-block__refs">
                          <span>Ref by:</span>
                          {heapObj.referencedBy && heapObj.referencedBy.length > 0 ? (
                            heapObj.referencedBy.map((refName) => (
                              <span key={refName} className="heap-block__ref-tag">
                                {refName}
                              </span>
                            ))
                          ) : (
                            <em>unreferenced</em>
                          )}
                        </div>
                      </div>

                      <div className="heap-block__body">
                        <div className="array-grid" role="grid" aria-label="Array elements">
                          {heapObj.elements.map((elementValue, index) => {
                            const isModified =
                              highlightChanges &&
                              heapObj.modifiedIndices &&
                              heapObj.modifiedIndices.includes(index);

                            return (
                              <div
                                key={index}
                                className={`array-slot ${isModified ? 'is-modified' : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedItem({
                                    type: 'array-slot',
                                    data: {
                                      objectId: heapObj.objectId,
                                      index,
                                      value: elementValue,
                                      heapObj,
                                    },
                                  });
                                }}
                                title={`Index ${index}: ${elementValue}`}
                              >
                                <span className="array-slot__index">[{index}]</span>
                                <span className="array-slot__value">{elementValue}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {/* ==================================================================== */}
      {/* SECTION C: MEMORY INSPECTOR                                          */}
      {/* ==================================================================== */}
      <section className="memory-inspector" aria-label="Memory Inspector">
        <div className="memory-inspector__header">
          <h4>
            <span>🔍 Memory Inspector</span>
          </h4>
          <span className="memory-inspector__badge">
            {selectedItem
              ? selectedItem.type.toUpperCase().replace('-', ' ')
              : 'SELECT AN ELEMENT'}
          </span>
        </div>

        {selectedItem ? (
          <div className="memory-inspector__grid">
            {selectedItem.type === 'variable' && (
              <>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Variable Name</span>
                  <strong className="memory-inspector__val">{selectedItem.data.name}</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Data Type</span>
                  <span className="memory-inspector__val">{selectedItem.data.type}</span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Current Value</span>
                  <strong className="memory-inspector__val">
                    {selectedItem.data.isReference
                      ? `Reference → ${selectedItem.data.heapRef}`
                      : String(selectedItem.data.value)}
                  </strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Previous Value</span>
                  <span className="memory-inspector__val">
                    {selectedItem.data.previousValue !== undefined
                      ? String(selectedItem.data.previousValue)
                      : 'None'}
                  </span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Memory Location</span>
                  <span className="memory-inspector__val">
                    Stack Frame ({selectedItem.frame?.methodName || 'main'})
                  </span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Scope & Status</span>
                  <span className="memory-inspector__val">
                    {selectedItem.data.scope} • {selectedItem.data.status}
                  </span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Declaration Line</span>
                  <span className="memory-inspector__val">Line {selectedItem.data.declarationLine}</span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Last Modified Line</span>
                  <span className="memory-inspector__val">Line {selectedItem.data.lastModifiedLine}</span>
                </div>
              </>
            )}

            {selectedItem.type === 'heap' && (
              <>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Object Reference ID</span>
                  <strong className="memory-inspector__val">{selectedItem.data.objectId}</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Data Type</span>
                  <span className="memory-inspector__val">{selectedItem.data.dataType}</span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Array Length</span>
                  <strong className="memory-inspector__val">
                    {selectedItem.data.elements.length} elements
                  </strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Allocated Memory</span>
                  <span className="memory-inspector__val">
                    {selectedItem.data.elements.length * 4} bytes (approx)
                  </span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Referencing Variables</span>
                  <strong className="memory-inspector__val">
                    {selectedItem.data.referencedBy && selectedItem.data.referencedBy.length > 0
                      ? selectedItem.data.referencedBy.join(', ')
                      : 'None'}
                  </strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Allocated at Line</span>
                  <span className="memory-inspector__val">Line {selectedItem.data.createdLine}</span>
                </div>
              </>
            )}

            {selectedItem.type === 'array-slot' && (
              <>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Heap Object</span>
                  <strong className="memory-inspector__val">{selectedItem.data.objectId}</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Slot Index</span>
                  <strong className="memory-inspector__val">[{selectedItem.data.index}]</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Element Value</span>
                  <strong className="memory-inspector__val">{selectedItem.data.value}</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Array Bounds</span>
                  <span className="memory-inspector__val">
                    Index {selectedItem.data.index} of {selectedItem.data.heapObj.elements.length}
                  </span>
                </div>
              </>
            )}

            {selectedItem.type === 'frame' && (
              <>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Method Name</span>
                  <strong className="memory-inspector__val">{selectedItem.data.methodName}()</strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Call Depth</span>
                  <span className="memory-inspector__val">Level {selectedItem.data.callDepth}</span>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Local Variables</span>
                  <strong className="memory-inspector__val">
                    {selectedItem.data.variables.length} active variables
                  </strong>
                </div>
                <div className="memory-inspector__item">
                  <span className="memory-inspector__label">Execution State</span>
                  <span className="memory-inspector__val">
                    {selectedItem.data.frameId === activeFrameId ? 'Active Top Frame' : 'Suspended Caller'}
                  </span>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="memory-empty-state" style={{ minHeight: '80px', padding: '16px' }}>
            <p>Click any variable in Stack Memory, array cell in Heap Memory, or Stack Frame to inspect deep diagnostics.</p>
          </div>
        )}
      </section>
    </div>
  );
}
