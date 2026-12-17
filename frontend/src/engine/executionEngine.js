/**
 * CodeLens Safe Java Execution Engine & Memory State Tracker
 * Interprets a documented subset of Java safely in the browser without eval().
 * Produces immutable execution snapshots with complete Stack & Heap memory states.
 */

const MAX_STEPS = 500;
const MAX_CALL_DEPTH = 30;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((text, index) => ({ text: text.replace(/\/\/.*$/, '').trim(), line: index + 1 }))
    .filter(({ text }) => text);
}

export function findMatchingBrace(lines, start) {
  let depth = 0;
  for (let index = start; index < lines.length; index += 1) {
    depth += (lines[index].text.match(/{/g) || []).length;
    depth -= (lines[index].text.match(/}/g) || []).length;
    if (depth === 0) return index;
  }
  return -1;
}

function createState(inputs) {
  return {
    stack: [
      {
        frameId: 'frame_0',
        methodName: 'main',
        callDepth: 0,
        isActive: true,
        returnType: 'void',
        variables: [],
      },
    ],
    heap: [],
    output: [],
    snapshots: [],
    sequence: 0,
    inputIndex: 0,
    inputs,
    pendingInput: null,
    status: 'running',
    heapCounter: 1,
    frameCounter: 1,
    lastEvent: null,
    methods: {},
  };
}

function getActiveFrame(state) {
  return state.stack[state.stack.length - 1];
}

function findVariableInFrame(frame, name) {
  if (!frame) return null;
  for (let i = frame.variables.length - 1; i >= 0; i -= 1) {
    if (frame.variables[i].name === name && frame.variables[i].status !== 'out_of_scope') {
      return frame.variables[i];
    }
  }
  return null;
}

function findHeapObject(state, heapRef) {
  return state.heap.find((obj) => obj.objectId === heapRef) || null;
}

function syncReferencedBy(state) {
  const refMap = {};
  state.stack.forEach((frame) => {
    frame.variables.forEach((v) => {
      if (v.isReference && v.heapRef && v.status !== 'out_of_scope') {
        if (!refMap[v.heapRef]) refMap[v.heapRef] = [];
        if (!refMap[v.heapRef].includes(v.name)) {
          refMap[v.heapRef].push(v.name);
        }
      }
    });
  });
  state.heap.forEach((obj) => {
    obj.referencedBy = refMap[obj.objectId] || [];
  });
}

function getFlatVariables(state) {
  const vars = {};
  const frame = getActiveFrame(state);
  if (frame) {
    frame.variables.forEach((v) => {
      if (v.status !== 'out_of_scope') {
        vars[v.name] = v.value;
      }
    });
  }
  return vars;
}

function getFlatArrays(state) {
  const arrays = {};
  const frame = getActiveFrame(state);
  if (frame) {
    frame.variables.forEach((v) => {
      if (v.isReference && v.heapRef && v.status !== 'out_of_scope') {
        const heapObj = findHeapObject(state, v.heapRef);
        if (heapObj && heapObj.objectType === 'array') {
          arrays[v.name] = [...heapObj.elements];
        }
      }
    });
  }
  return arrays;
}

function makeSnapshot(state, line, event, explanation, details = {}) {
  syncReferencedBy(state);

  const activeFrame = getActiveFrame(state);
  const memoryState = {
    stack: clone(state.stack),
    heap: clone(state.heap),
    activeFrameId: activeFrame ? activeFrame.frameId : null,
    activeMethod: activeFrame ? activeFrame.methodName : '',
    callDepth: activeFrame ? activeFrame.callDepth : 0,
    lastEvent: {
      type: event,
      line,
      explanation,
      details,
    },
  };

  return {
    eventId: `${state.sequence}-${event}`,
    sequence: state.sequence,
    line,
    event,
    explanation,
    variables: getFlatVariables(state),
    arrays: getFlatArrays(state),
    output: [...state.output],
    status: state.status,
    pendingInput: state.pendingInput ? { ...state.pendingInput } : null,
    details,
    memoryState,
  };
}

function record(state, line, event, explanation, details = {}) {
  if (state.sequence >= MAX_STEPS) throw new Error(`Execution stopped after ${MAX_STEPS} steps.`);
  state.sequence += 1;
  state.lastEvent = { type: event, line, explanation, details };
  state.snapshots.push(makeSnapshot(state, line, event, explanation, details));
}

function splitArgs(str) {
  const args = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < str.length; i += 1) {
    const c = str[i];
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (c === ',' && depth === 0) {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += c;
  }
  if (current.trim()) args.push(current.trim());
  return args;
}

function evaluateExpression(expression, state) {
  const variables = getFlatVariables(state);
  const arrays = getFlatArrays(state);

  // Check if expression contains a method call: methodName(args)
  const methodCallPattern = /\b([A-Za-z_]\w*)\s*\(([^)]*)\)/;
  let match;
  let exprWorking = expression.trim();

  while ((match = exprWorking.match(methodCallPattern))) {
    const methodName = match[1];
    if (state.methods && state.methods[methodName]) {
      const argsRaw = match[2].trim() ? splitArgs(match[2]) : [];
      const evaluatedArgs = argsRaw.map((arg) => evaluateExpression(arg, state));
      const returnValue = invokeMethod(methodName, evaluatedArgs, state);
      exprWorking = exprWorking.replace(match[0], String(returnValue ?? 0));
    } else {
      break;
    }
  }

  const value = exprWorking
    .replace(/\btrue\b/g, '1')
    .replace(/\bfalse\b/g, '0')
    .replace(/(\w+)\s*\[\s*([^\]]+)\s*\]/g, (_, name, indexExpression) => {
      let elements = arrays[name];
      if (!elements) {
        const frame = getActiveFrame(state);
        const v = findVariableInFrame(frame, name);
        if (v && v.isReference && v.heapRef) {
          const heapObj = findHeapObject(state, v.heapRef);
          if (heapObj) elements = heapObj.elements;
        }
      }
      if (!elements) throw new Error(`Unknown array: ${name}`);
      const index = Number(evaluateExpression(indexExpression, state));
      if (index < 0 || index >= elements.length) {
        throw new Error(`Array index out of bounds: index ${index} for length ${elements.length}`);
      }
      return String(elements[index] ?? 0);
    })
    .replace(/\b(\w+)\.length\b/g, (_, name) => {
      let elements = arrays[name];
      if (!elements) {
        const frame = getActiveFrame(state);
        const v = findVariableInFrame(frame, name);
        if (v && v.isReference && v.heapRef) {
          const heapObj = findHeapObject(state, v.heapRef);
          if (heapObj) elements = heapObj.elements;
        }
      }
      if (!elements) throw new Error(`Unknown array: ${name}`);
      return String(elements.length);
    })
    .replace(/\b([A-Za-z_]\w*)\b/g, (tokenMatch) => {
      if (Object.prototype.hasOwnProperty.call(variables, tokenMatch)) {
        return String(variables[tokenMatch]);
      }
      return tokenMatch;
    })
    .replace(/[^0-9+\-*/%().<>=!&| \t]/g, '');

  if (!value.trim() || !/^[0-9+\-*/%().<>=!&| \t]+$/.test(value)) {
    throw new Error(`Unsupported expression: ${expression.trim()}`);
  }

  const tokens = value.match(/(?:\d+(?:\.\d+)?)|===|!==|==|!=|<=|>=|&&|\|\||[()+\-*/%<>!]/g) || [];
  const precedence = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  const output = [];
  const operators = [];

  tokens.forEach((token) => {
    if (/^\d/.test(token)) output.push(Number(token));
    else if (token === '(') operators.push(token);
    else if (token === ')') {
      while (operators.at(-1) !== '(') output.push(operators.pop());
      operators.pop();
    } else {
      while (operators.length && operators.at(-1) !== '(' && precedence[operators.at(-1)] >= precedence[token]) {
        output.push(operators.pop());
      }
      operators.push(token);
    }
  });
  while (operators.length) output.push(operators.pop());

  const evalStack = [];
  output.forEach((token) => {
    if (typeof token === 'number') evalStack.push(token);
    else {
      const right = evalStack.pop();
      const left = evalStack.pop();
      if (token === '+') evalStack.push(left + right);
      else if (token === '-') evalStack.push(left - right);
      else if (token === '*') evalStack.push(left * right);
      else if (token === '/') {
        if (right === 0) throw new Error('ArithmeticException: / by zero');
        evalStack.push(Math.trunc(left / right));
      } else if (token === '%') {
        if (right === 0) throw new Error('ArithmeticException: % by zero');
        evalStack.push(left % right);
      } else if (token === '<') evalStack.push(left < right ? 1 : 0);
      else if (token === '>') evalStack.push(left > right ? 1 : 0);
      else if (token === '<=') evalStack.push(left <= right ? 1 : 0);
      else if (token === '>=') evalStack.push(left >= right ? 1 : 0);
      else if (token === '==') evalStack.push(left === right ? 1 : 0);
      else if (token === '!=') evalStack.push(left !== right ? 1 : 0);
      else if (token === '&&') evalStack.push(left && right ? 1 : 0);
      else if (token === '||') evalStack.push(left || right ? 1 : 0);
    }
  });
  return evalStack[0] ?? 0;
}

function invokeMethod(methodName, evaluatedArgs, state) {
  const method = state.methods[methodName];
  if (!method) throw new Error(`Method ${methodName} not found.`);
  if (state.stack.length >= MAX_CALL_DEPTH) {
    throw new Error(`StackOverflowError: Call depth exceeded limit of ${MAX_CALL_DEPTH}`);
  }

  const frameId = `frame_${state.frameCounter++}`;
  const callDepth = state.stack.length;

  getActiveFrame(state).isActive = false;

  const newFrame = {
    frameId,
    methodName,
    callDepth,
    isActive: true,
    returnType: method.returnType,
    variables: [],
  };

  method.params.forEach((param, index) => {
    const val = evaluatedArgs[index] ?? 0;
    const isRef = param.type.endsWith('[]');
    newFrame.variables.push({
      id: `${frameId}_${param.name}`,
      name: param.name,
      type: param.type,
      value: val,
      isReference: isRef,
      heapRef: isRef ? val : null,
      scope: 'parameter',
      scopeLevel: 0,
      declarationLine: method.line,
      lastModifiedLine: method.line,
      previousValue: undefined,
      status: 'created',
    });
  });

  state.stack.push(newFrame);

  const argSummary = method.params.map((p, i) => `${p.name} = ${evaluatedArgs[i] ?? 0}`).join(', ');
  record(
    state,
    method.line,
    'METHOD_CALLED',
    `Called method '${methodName}(${argSummary})' at call depth ${callDepth}. Pushed a new stack frame.`,
    { methodName, callDepth, frameId, args: evaluatedArgs, location: 'stack' }
  );

  let returnValue;
  try {
    const res = executeRange(method.lines, 0, method.lines.length, state, 0);
    returnValue = res?.returnValue;
  } finally {
    const poppedFrame = state.stack.pop();
    if (state.stack.length > 0) {
      getActiveFrame(state).isActive = true;
    }
    record(
      state,
      method.line,
      'METHOD_RETURNED',
      `Method '${methodName}' completed and returned ${returnValue !== undefined ? returnValue : 'void'}. Popped stack frame.`,
      { methodName, callDepth, frameId: poppedFrame.frameId, returnValue, location: 'stack' }
    );
  }

  return returnValue;
}

function executeStatement(statement, line, state, scopeLevel = 0) {
  statement = statement.replace(/;$/, '').trim();
  if (/^(?:Scanner\s+\w+\s*=\s*new\s+Scanner|import |public |class |new Scanner)/.test(statement)) {
    return true;
  }

  const activeFrame = getActiveFrame(state);

  // Return statement
  const returnMatch = statement.match(/^return(?:\s+(.*))?$/);
  if (returnMatch) {
    const expr = returnMatch[1]?.trim();
    const val = expr ? evaluateExpression(expr, state) : undefined;
    return { returnValue: val };
  }

  // Scanner nextInt / nextLine
  const inputMatch = statement.match(/(?:int|String)\s+(\w+)\s*=\s*sc\.(nextInt|nextLine)\s*\(\s*\)/);
  if (inputMatch) {
    const [, name, method] = inputMatch;
    if (state.inputIndex >= state.inputs.length) {
      state.pendingInput = { variable: name, type: method === 'nextInt' ? 'integer' : 'text', prompt: `Enter a value for ${name}` };
      state.status = 'paused';
      record(state, line, 'INPUT_REQUIRED', `Execution paused while waiting for input '${name}'.`, { variable: name });
      return false;
    }
    const raw = state.inputs[state.inputIndex];
    state.inputIndex += 1;
    const value = method === 'nextInt' ? Number(raw) : String(raw);
    if (method === 'nextInt' && !Number.isInteger(value)) throw new Error(`${raw} is not a valid integer input.`);

    const existingVar = findVariableInFrame(activeFrame, name);
    if (existingVar) {
      const before = existingVar.value;
      existingVar.value = value;
      existingVar.previousValue = before;
      existingVar.lastModifiedLine = line;
      existingVar.status = 'updated';
      record(state, line, 'VARIABLE_UPDATED', `Variable '${name}' received input ${value}.`, { name, before, value, frameId: activeFrame.frameId, location: 'stack' });
    } else {
      activeFrame.variables.push({
        id: `${activeFrame.frameId}_${name}`,
        name,
        type: method === 'nextInt' ? 'int' : 'String',
        value,
        isReference: false,
        heapRef: null,
        scope: scopeLevel === 0 ? 'local' : 'block',
        scopeLevel,
        declarationLine: line,
        lastModifiedLine: line,
        previousValue: undefined,
        status: 'created',
      });
      record(state, line, 'VARIABLE_CREATED', `Created local variable '${name}' from input with value ${value}.`, { name, value, frameId: activeFrame.frameId, location: 'stack' });
    }
    return true;
  }

  // Print statements
  const printMatch = statement.match(/System\.out\.(print|println)\s*\((.*)\)/);
  if (printMatch) {
    const [, mode, expression] = printMatch;
    const text = expression.trim().replace(/^"(.*)"$/, '$1');
    const value = /^".*"$/.test(expression.trim()) ? text : String(evaluateExpression(expression, state));
    if (mode === 'println') state.output.push(value);
    else {
      if (state.output.length === 0) state.output.push('');
      state.output[state.output.length - 1] = `${state.output.at(-1) || ''}${value}`;
    }
    record(state, line, 'OUTPUT_WRITTEN', `Wrote "${value}" to the console.`, { value });
    return true;
  }

  // Array creation with 'new int[size]'
  const newArrayMatch = statement.match(/int\[\]\s+(\w+)\s*=\s*new\s+int\s*\[\s*([^\]]+)\s*\]/);
  if (newArrayMatch) {
    const [, name, sizeExpr] = newArrayMatch;
    const size = Number(evaluateExpression(sizeExpr, state));
    if (size < 0) throw new Error(`NegativeArraySizeException: ${size}`);
    const heapId = `REF_${String(state.heapCounter++).padStart(2, '0')}`;
    const heapObj = {
      objectId: heapId,
      objectType: 'array',
      dataType: 'int[]',
      elements: Array(size).fill(0),
      modifiedIndices: [],
      createdLine: line,
      lastModifiedLine: line,
      referencedBy: [name],
    };
    state.heap.push(heapObj);

    activeFrame.variables.push({
      id: `${activeFrame.frameId}_${name}`,
      name,
      type: 'int[]',
      value: heapId,
      isReference: true,
      heapRef: heapId,
      scope: scopeLevel === 0 ? 'local' : 'block',
      scopeLevel,
      declarationLine: line,
      lastModifiedLine: line,
      previousValue: undefined,
      status: 'created',
    });

    record(
      state,
      line,
      'ARRAY_CREATED',
      `Allocated heap array ${heapId} with ${size} slots. Variable '${name}' on stack holds reference ${heapId}.`,
      { name, heapRef: heapId, length: size, location: 'heap' }
    );
    return true;
  }

  // Array creation with literal: int[] arr = {10, 20, 30};
  const literalArrayMatch = statement.match(/^int\[\]\s+(\w+)\s*=\s*\{(.*)\}$/);
  if (literalArrayMatch) {
    const [, name, valuesRaw] = literalArrayMatch;
    const elements = valuesRaw.trim()
      ? valuesRaw.split(',').map((val) => evaluateExpression(val, state))
      : [];
    const heapId = `REF_${String(state.heapCounter++).padStart(2, '0')}`;
    const heapObj = {
      objectId: heapId,
      objectType: 'array',
      dataType: 'int[]',
      elements,
      modifiedIndices: [],
      createdLine: line,
      lastModifiedLine: line,
      referencedBy: [name],
    };
    state.heap.push(heapObj);

    activeFrame.variables.push({
      id: `${activeFrame.frameId}_${name}`,
      name,
      type: 'int[]',
      value: heapId,
      isReference: true,
      heapRef: heapId,
      scope: scopeLevel === 0 ? 'local' : 'block',
      scopeLevel,
      declarationLine: line,
      lastModifiedLine: line,
      previousValue: undefined,
      status: 'created',
    });

    record(
      state,
      line,
      'ARRAY_CREATED',
      `Allocated heap array ${heapId} with ${elements.length} values. Variable '${name}' on stack holds reference ${heapId}.`,
      { name, heapRef: heapId, length: elements.length, location: 'heap' }
    );
    return true;
  }

  // Array reference assignment: int[] arr2 = arr1; OR arr2 = arr1;
  const refAssignMatch =
    statement.match(/^(?:int\[\]\s+)?(\w+)\s*=\s*(\w+)$/) &&
    !statement.startsWith('return');
  if (refAssignMatch) {
    const match = statement.match(/^(?:(int\[\])\s+)?(\w+)\s*=\s*(\w+)$/);
    if (match) {
      const isDecl = Boolean(match[1]);
      const targetName = match[2];
      const sourceName = match[3];

      const sourceVar = findVariableInFrame(activeFrame, sourceName);
      if (sourceVar && sourceVar.isReference) {
        const heapRef = sourceVar.heapRef;
        if (isDecl) {
          activeFrame.variables.push({
            id: `${activeFrame.frameId}_${targetName}`,
            name: targetName,
            type: sourceVar.type,
            value: heapRef,
            isReference: true,
            heapRef,
            scope: scopeLevel === 0 ? 'local' : 'block',
            scopeLevel,
            declarationLine: line,
            lastModifiedLine: line,
            previousValue: undefined,
            status: 'created',
          });
        } else {
          const targetVar = findVariableInFrame(activeFrame, targetName);
          if (targetVar) {
            targetVar.value = heapRef;
            targetVar.heapRef = heapRef;
            targetVar.isReference = true;
            targetVar.lastModifiedLine = line;
            targetVar.status = 'updated';
          }
        }
        record(
          state,
          line,
          'REFERENCE_CREATED',
          `Variable '${targetName}' was assigned reference ${heapRef}. Both '${sourceName}' and '${targetName}' now point to the same heap object.`,
          { name: targetName, sourceName, heapRef, location: 'stack' }
        );
        return true;
      }
    }
  }

  // Array element update: arr[index] = expr;
  const arrayUpdateMatch = statement.match(/^(\w+)\s*\[\s*([^\]]+)\s*\]\s*=\s*(.*)$/);
  if (arrayUpdateMatch) {
    const [, name, indexExpr, expr] = arrayUpdateMatch;
    const arrayVar = findVariableInFrame(activeFrame, name);
    if (!arrayVar || !arrayVar.isReference) throw new Error(`Unknown array variable: ${name}`);
    const heapObj = findHeapObject(state, arrayVar.heapRef);
    if (!heapObj) throw new Error(`Heap object ${arrayVar.heapRef} not found for ${name}`);

    const index = Number(evaluateExpression(indexExpr, state));
    if (index < 0 || index >= heapObj.elements.length) {
      throw new Error(`Array index out of bounds: index ${index} for length ${heapObj.elements.length}`);
    }
    const before = heapObj.elements[index];
    const value = evaluateExpression(expr, state);
    heapObj.elements[index] = value;
    heapObj.modifiedIndices = [index];
    heapObj.lastModifiedLine = line;

    record(
      state,
      line,
      'ARRAY_ELEMENT_UPDATED',
      `Modified ${name}[${index}] in heap object ${heapObj.objectId} from ${before} to ${value}.`,
      { name, heapRef: heapObj.objectId, index, before, value, location: 'heap' }
    );
    return true;
  }

  // Compound assignments: a += b; a -= b; a *= b; a /= b;
  const compoundMatch = statement.match(/^(\w+)\s*(\+=|-=|\*=|(?<!\/)\/=|%=)\s*(.*)$/);
  if (compoundMatch) {
    const [, name, op, expr] = compoundMatch;
    const baseOp = op[0];
    return executeStatement(`${name} = ${name} ${baseOp} (${expr})`, line, state, scopeLevel);
  }

  // Standalone increments/decrements: i++; ++i; i--; --i;
  const incDecMatch = statement.match(/^(?:\+\+(\w+)|(\w+)\+\+|--(\w+)|(\w+)--)$/);
  if (incDecMatch) {
    const name = incDecMatch[1] || incDecMatch[2] || incDecMatch[3] || incDecMatch[4];
    const isInc = statement.includes('++');
    return executeStatement(`${name} = ${name} ${isInc ? '+' : '-'} 1`, line, state, scopeLevel);
  }

  // Scalar variable declaration or assignment
  const declaration = statement.match(/^(int|long|double|float|boolean|String)\s+(\w+)(?:\s*=\s*(.*))?$/);
  const assignment = statement.match(/^(\w+)\s*=\s*(.*)$/);
  const match = declaration || assignment;
  if (match) {
    const isDeclaration = Boolean(declaration);
    const type = isDeclaration ? declaration[1] : null;
    const name = match[isDeclaration ? 2 : 1];
    const expression = isDeclaration ? declaration[3] : assignment[2];

    let defaultValue = 0;
    if (type === 'boolean') defaultValue = false;
    else if (type === 'String') defaultValue = '';

    const value = expression !== undefined && expression.trim() !== ''
      ? (type === 'String' && /^".*"$/.test(expression.trim())
          ? expression.trim().replace(/^"(.*)"$/, '$1')
          : evaluateExpression(expression, state))
      : defaultValue;

    const existingVar = findVariableInFrame(activeFrame, name);
    if (existingVar && !isDeclaration) {
      const before = existingVar.value;
      existingVar.value = value;
      existingVar.previousValue = before;
      existingVar.lastModifiedLine = line;
      existingVar.status = 'updated';
      record(
        state,
        line,
        'VARIABLE_UPDATED',
        `Variable '${name}' changed from ${before} to ${value} in stack frame '${activeFrame.methodName}'.`,
        { name, before, value, frameId: activeFrame.frameId, location: 'stack' }
      );
    } else {
      activeFrame.variables.push({
        id: `${activeFrame.frameId}_${name}`,
        name,
        type: type || 'int',
        value,
        isReference: false,
        heapRef: null,
        scope: scopeLevel === 0 ? 'local' : 'block',
        scopeLevel,
        declarationLine: line,
        lastModifiedLine: line,
        previousValue: undefined,
        status: 'created',
      });
      record(
        state,
        line,
        'VARIABLE_CREATED',
        `Created local variable '${name}' (${type || 'int'}) with value ${value} in stack frame '${activeFrame.methodName}'.`,
        { name, type: type || 'int', value, frameId: activeFrame.frameId, location: 'stack', scope: scopeLevel === 0 ? 'local' : 'block' }
      );
    }
    return true;
  }

  // Standalone method call as statement: e.g. helper(); or factorial(3);
  const standaloneMethodCall = statement.match(/^([A-Za-z_]\w*)\s*\(([^)]*)\)$/);
  if (standaloneMethodCall && state.methods[standaloneMethodCall[1]]) {
    const methodName = standaloneMethodCall[1];
    const argsRaw = standaloneMethodCall[2].trim() ? splitArgs(standaloneMethodCall[2]) : [];
    const evaluatedArgs = argsRaw.map((arg) => evaluateExpression(arg, state));
    invokeMethod(methodName, evaluatedArgs, state);
    return true;
  }

  if (/^(return|[{}])/.test(statement)) {
    return true;
  }
  throw new Error(`Unsupported statement on line ${line}: ${statement}`);
}

function cleanUpScope(state, scopeLevel, line) {
  const activeFrame = getActiveFrame(state);
  if (!activeFrame) return;
  const outOfScopeVars = [];
  activeFrame.variables.forEach((v) => {
    if (v.scopeLevel >= scopeLevel && v.status !== 'out_of_scope') {
      v.status = 'out_of_scope';
      outOfScopeVars.push(v.name);
    }
  });
  if (outOfScopeVars.length > 0) {
    record(
      state,
      line,
      'VARIABLE_OUT_OF_SCOPE',
      `Variable(s) ${outOfScopeVars.map((n) => `'${n}'`).join(', ')} went out of scope as block ended.`,
      { names: outOfScopeVars, frameId: activeFrame.frameId, location: 'stack' }
    );
  }
}

function executeRange(lines, start, end, state, scopeLevel = 0) {
  let index = start;
  while (index < end && state.status === 'running') {
    const { text, line } = lines[index];
    if (text === '}' || text === '{') {
      index += 1;
      continue;
    }

    if (/^(?:public\s+|private\s+|protected\s+)?(?:static\s+)?(?:class\s+\w+|void\s+main)/.test(text)) {
      index += 1;
      continue;
    }

    const forMatch = text.match(/for\s*\(\s*(?:int\s+)?(\w+)\s*=\s*(.*?);\s*(.*?);\s*([^)]*)\)\s*\{/);
    const whileMatch = text.match(/while\s*\((.*?)\)\s*\{/);
    const ifMatch = text.match(/if\s*\((.*?)\)\s*\{/);

    if (forMatch || whileMatch || ifMatch) {
      const blockEnd = findMatchingBrace(lines, index);
      if (blockEnd < 0) throw new Error(`Missing closing brace for line ${line}.`);

      if (forMatch) {
        const loopScope = scopeLevel + 1;
        executeStatement(`${forMatch[1]} = ${forMatch[2]}`, line, state, loopScope);
        let iteration = 0;
        while (evaluateExpression(forMatch[3], state) && state.status === 'running') {
          record(state, line, 'LOOP_ITERATION_STARTED', `Started loop iteration ${iteration} for loop at line ${line}.`, { iteration });
          const res = executeRange(lines, index + 1, blockEnd, state, loopScope + 1);
          if (res?.returnValue !== undefined) {
            cleanUpScope(state, loopScope, line);
            return res;
          }
          const update = forMatch[4].trim();
          if (update.endsWith('++')) {
            const varName = update.slice(0, -2).trim();
            const v = findVariableInFrame(getActiveFrame(state), varName);
            if (v) {
              const before = v.value;
              v.value += 1;
              v.status = 'updated';
              record(state, line, 'VARIABLE_UPDATED', `Loop step: incremented ${varName} from ${before} to ${v.value}.`, { name: varName, before, value: v.value });
            }
          } else if (update.endsWith('--')) {
            const varName = update.slice(0, -2).trim();
            const v = findVariableInFrame(getActiveFrame(state), varName);
            if (v) {
              const before = v.value;
              v.value -= 1;
              v.status = 'updated';
              record(state, line, 'VARIABLE_UPDATED', `Loop step: decremented ${varName} from ${before} to ${v.value}.`, { name: varName, before, value: v.value });
            }
          } else {
            executeStatement(update, line, state, loopScope);
          }
          iteration += 1;
          if (iteration > MAX_STEPS) throw new Error('Loop exceeded execution-step limit.');
        }
        cleanUpScope(state, loopScope, lines[blockEnd]?.line || line);
      } else if (whileMatch) {
        const loopScope = scopeLevel + 1;
        let iteration = 0;
        while (evaluateExpression(whileMatch[1], state) && state.status === 'running') {
          record(state, line, 'LOOP_ITERATION_STARTED', `Started while-loop iteration ${iteration}.`, { iteration });
          const res = executeRange(lines, index + 1, blockEnd, state, loopScope);
          if (res?.returnValue !== undefined) {
            cleanUpScope(state, loopScope, line);
            return res;
          }
          iteration += 1;
          if (iteration > MAX_STEPS) throw new Error('Loop exceeded execution-step limit.');
        }
        cleanUpScope(state, loopScope, lines[blockEnd]?.line || line);
      } else {
        const condition = Boolean(evaluateExpression(ifMatch[1], state));
        record(state, line, 'CONDITION_EVALUATED', `Evaluated if-condition (${ifMatch[1].trim()}) -> ${condition}.`, { condition });
        const ifScope = scopeLevel + 1;
        if (condition) {
          const res = executeRange(lines, index + 1, blockEnd, state, ifScope);
          cleanUpScope(state, ifScope, lines[blockEnd]?.line || line);
          if (res?.returnValue !== undefined) return res;

          const elseLine = lines[blockEnd + 1];
          if (elseLine?.text === 'else {' || elseLine?.text.startsWith('else if')) {
            index = findMatchingBrace(lines, blockEnd + 1);
          }
        } else {
          const elseLine = lines[blockEnd + 1];
          if (elseLine?.text === 'else {' || elseLine?.text.startsWith('else if')) {
            const elseEnd = findMatchingBrace(lines, blockEnd + 1);
            const res = executeRange(lines, blockEnd + 2, elseEnd, state, ifScope);
            cleanUpScope(state, ifScope, lines[elseEnd]?.line || line);
            if (res?.returnValue !== undefined) return res;
            index = elseEnd;
          }
        }
      }
      index = blockEnd + 1;
      if (ifMatch && (lines[index]?.text === 'else {' || lines[index]?.text.startsWith('else if'))) {
        index = findMatchingBrace(lines, index) + 1;
      }
      continue;
    }

    record(state, line, 'LINE_STARTED', `Started executing line ${line}: ${text}`);
    const res = executeStatement(text.trim(), line, state, scopeLevel);
    if (res?.returnValue !== undefined) {
      return res;
    }
    index += 1;
  }
}

function parseMethods(lines) {
  const methods = {};
  for (let i = 0; i < lines.length; i += 1) {
    const { text, line } = lines[i];
    const funcMatch = text.match(
      /(?:public|private|protected|\s)*\s*static\s+([A-Za-z0-9_\[\]]+)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/
    );
    if (funcMatch) {
      const returnType = funcMatch[1];
      const name = funcMatch[2];
      const paramsRaw = funcMatch[3].trim();
      const end = findMatchingBrace(lines, i);
      if (end < 0) throw new Error(`Missing closing brace for method ${name} at line ${line}`);

      const params = paramsRaw
        ? paramsRaw.split(',').map((p) => {
            const parts = p.trim().split(/\s+/);
            return { type: parts[0], name: parts[1] };
          })
        : [];

      methods[name] = {
        name,
        returnType,
        params,
        line,
        startLine: i + 1,
        endLine: end,
        lines: lines.slice(i + 1, end),
      };
      i = end;
    }
  }
  return methods;
}

export function executeJava(code, inputs = []) {
  const state = createState(inputs);
  try {
    const lines = stripComments(code);
    if (lines.length === 0) {
      state.status = 'completed';
      record(state, 1, 'EXECUTION_COMPLETED', 'Program is empty. No statements to execute.');
      return {
        snapshots: state.snapshots,
        status: state.status,
        pendingInput: null,
        error: null,
      };
    }

    const methods = parseMethods(lines);
    state.methods = methods;

    if (methods.main) {
      executeRange(methods.main.lines, 0, methods.main.lines.length, state, 0);
    } else {
      executeRange(lines, 0, lines.length, state, 0);
    }

    if (state.status === 'running') {
      state.status = 'completed';
      record(state, lines.at(-1)?.line || 1, 'EXECUTION_COMPLETED', 'Execution completed successfully.');
    }
  } catch (error) {
    state.status = 'error';
    record(state, 1, 'EXECUTION_ERROR', error.message);
  }
  return {
    snapshots: state.snapshots,
    status: state.status,
    pendingInput: state.pendingInput,
    error: state.status === 'error' ? state.snapshots.at(-1)?.explanation : null,
  };
}

export const DEMO_CODE = `public class Main {
    public static void main(String[] args) {
        int[] values = {8, 3, 5, 1, 9, 2, 6, 4};
        int[] temp = new int[8];
        int width = 1;

        for (width = 1; width < values.length; width = width * 2) {
            for (int left = 0; left < values.length; left = left + width * 2) {
                int mid = left + width;
                int right = left + width * 2;
                if (right > values.length) {
                    right = values.length;
                }
                int i = left;
                int j = mid;
                int k = left;

                while (i < mid && j < right) {
                    if (values[i] <= values[j]) {
                        temp[k] = values[i];
                        i = i + 1;
                    }
                    else {
                        temp[k] = values[j];
                        j = j + 1;
                    }
                    k = k + 1;
                }

                while (i < mid) {
                    temp[k] = values[i];
                    i = i + 1;
                    k = k + 1;
                }

                while (j < right) {
                    temp[k] = values[j];
                    j = j + 1;
                    k = k + 1;
                }

                for (int copy = left; copy < right; copy = copy + 1) {
                    values[copy] = temp[copy];
                }
            }
        }
        System.out.println(values[0]);
        System.out.println(values[1]);
        System.out.println(values[2]);
        System.out.println(values[3]);
        System.out.println(values[4]);
        System.out.println(values[5]);
        System.out.println(values[6]);
        System.out.println(values[7]);
    }
}`;
