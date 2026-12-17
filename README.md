# CodeLens – "See What Your Code Actually Does"

CodeLens is a modern, developer-focused educational platform that helps programmers understand code execution and memory allocation visually.

## Project Structure

```
CodeLens/
├── frontend/          # React + Vite client application
│   ├── src/
│   │   ├── components/
│   │   ├── engine/
│   │   ├── pages/
│   │   └── styles/
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── backend/           # Express + MongoDB API server
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── package.json
│   └── server.js
└── package.json       # Root workspace scripts
```

## Scripts

- `npm run install:all` (install root, frontend, and backend dependencies)
- `npm run dev` (frontend + backend concurrently)
- `npm run dev:frontend`
- `npm run dev:backend`
- `npm run build`
- `npm run preview`

## Run the App

Start MongoDB, then run the backend in one terminal:

```powershell
cd backend
npm start
```

In a second terminal, start the frontend:

```powershell
cd frontend
npm run dev
```

The signup and login forms use the backend at `http://localhost:5000`.

---

## ⚡ Interactive Memory Visualizer

The `/editor` workspace integrates a fully interactive **Memory Visualizer** powered by an execution-backed, client-side Java interpreter. It accurately models how Java organizes memory at runtime, helping learners demystify **Stack Memory**, **Heap Memory**, **Object References**, **Scope Rules**, and **Method Call Stacks / Recursion**.

### 1. Stack vs. Heap Memory Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      JAVA MEMORY MODEL                      │
├──────────────────────────────┬──────────────────────────────┤
│         STACK MEMORY         │         HEAP MEMORY          │
│   (Fast, LIFO, Scope-Bound)  │   (Dynamic, Reference-Bound) │
├──────────────────────────────┼──────────────────────────────┤
│  [Stack Frame: main()]       │  [Heap Block: REF_01]        │
│  ├── a: 10 (int)             │  ├── Array: int[]            │
│  ├── b: 20 (int)             │  ├── Length: 3               │
│  └── arr: ──(Reference)─────┼─►├── [0]: 10                 │
│                              │  ├── [1]: 50 (Updated!)      │
│  [Stack Frame: factorial(3)] │  └── [2]: 30                 │
│  ├── n: 3 (parameter)        │                              │
│  └── Status: Active Frame    │  Referenced by: arr          │
└──────────────────────────────┴──────────────────────────────┘
```

- **Stack Memory (Left Section):**
  - Manages active method call frames (e.g., `main()`, helper functions, recursive calls).
  - Stores primitive variables (`int`, `boolean`, `String`), loop iterators, and reference pointers.
  - Automatically pops and frees memory when a method returns or execution exits a block scope.
- **Heap Memory (Right Section):**
  - Stores dynamically allocated arrays (`int[]`) and objects created with `new` or literal syntax.
  - Each object possesses a stable identifier (`REF_01`, `REF_02`, etc.) and records all stack variables pointing to it.
  - Persists across function calls until no longer referenced.
- **Reference Connectors:**
  - Interactive SVG dynamic connector lines link stack reference badges to their heap blocks.
  - Hovering over a reference highlights its target heap object and visual connection path.

---

### 2. Supported Memory Operations

1. **Scalar Variable Declaration & Initialization:**
   ```java
   int a = 10;
   int b = 20;
   int c = a + b;
   ```
   *Allocates structured memory cells in the active stack frame with name, type, initial value, and scope.*

2. **Variable Mutation & Value Transitions:**
   ```java
   a = 50;
   ```
   *Smoothly flashes the existing cell, showing a transition from the old value (`10`) to the new value (`50`).*

3. **Array Allocation on Heap:**
   ```java
   int[] arr = {10, 20, 30};
   int[] buffer = new int[4];
   ```
   *Allocates an indexed memory block on the Heap. The stack variable receives reference `REF_01`.*

4. **Array Element Mutation:**
   ```java
   arr[1] = 50;
   ```
   *Pinpoints and highlights index `[1]` in the heap block. Old value `20` transitions to `50` without mutating other slots.*

5. **Multiple References to the Same Heap Object:**
   ```java
   int[] arr1 = {1, 2, 3};
   int[] arr2 = arr1;
   arr2[0] = 99;
   ```
   *Both `arr1` and `arr2` point to `REF_01`. Updating through `arr2[0]` immediately reflects when inspecting `arr1[0]`.*

6. **Block Scoping & Lifetime:**
   ```java
   int x = 10;
   if (x > 5) {
       int y = 20;
   }
   ```
   *Variable `y` exists only during block execution. When exiting the block, `y` is marked `out_of_scope` while `x` remains active.*

7. **Method Invocations & Recursive Stack Frames:**
   ```java
   public static int factorial(int n) {
       if (n <= 1) return 1;
       return n * factorial(n - 1);
   }
   ```
   *Each call pushes a new frame onto the call stack with incremented call depth. When the base case is reached, frames unwind and pop.*

---

### 3. How Memory Snapshots are Generated

Every operation in the Java interpreter produces an **immutable execution snapshot**:

```javascript
snapshot = {
  eventId: "12-VARIABLE_UPDATED",
  sequence: 12,
  line: 4,
  event: "VARIABLE_UPDATED",
  explanation: "Variable 'a' changed from 10 to 50 in stack frame 'main'.",
  memoryState: {
    stack: [ /* deep-cloned array of stack frames */ ],
    heap: [ /* deep-cloned array of heap objects */ ],
    activeFrameId: "frame_0",
    activeMethod: "main",
    callDepth: 0,
    lastEvent: { /* detailed event metadata */ }
  },
  variables: { a: 50, b: 20, c: 30 },
  arrays: { arr: [10, 50, 30] },
  output: [ ... ],
  status: "running"
}
```

Because snapshots are immutable historical records, moving **backward** (via `Previous step`) or scrubbing the timeline restores the exact memory state of that step with 100% mathematical precision.

---

### 4. Memory Inspector & Diagnostics

Clicking any memory element opens the **Memory Inspector**:

- **Stack Variables:** Variable name, data type, current value, previous value, memory location, scope level, declaration line, and last modified line.
- **Heap Objects:** Object ID (`REF_01`), data type, length, allocated bytes, referencing variable names, and allocation line.
- **Indexed Cells:** Slot index, value, and array bounds.
- **Stack Frames:** Method name, call depth, local variables count, and execution status (`Active` vs `Caller`).

---

### 5. Interactive Workspace Tabs

Users can switch between views without losing execution state:
- **`⚡ Split: Code & Memory`**: Java code editor with active line highlighting alongside the interactive Memory Visualizer.
- **`▦ Memory Visualizer (Full)`**: Dedicated full-width canvas for deep stack and heap exploration.
- **`📊 Variables`**: Classic scalar variable table and visual event card.
- **`⏱️ Execution Timeline`**: Complete list of all recorded execution steps with 1-click step jumping.
- **`🖥️ Console Output`**: Terminal view displaying `print` and `println` output.

---

### 6. Interpreter Capabilities & Limitations

| Feature | Support Status | Notes |
| :--- | :---: | :--- |
| Integer arithmetic & variables | Supported | `+`, `-`, `*`, `/`, `%`, compound assigns (`+=`, `-=`, etc.) |
| Strings and Booleans | Supported | `String`, `boolean`, concatenation, string comparisons |
| Console Output | Supported | `System.out.print` and `System.out.println` |
| Console Input | Supported | `Scanner.nextInt()` and `Scanner.nextLine()` with interactive pause modal |
| Conditionals & Loops | Supported | `if`, `else if`, `else`, `for`, `while` |
| Block Scoping | Supported | Variables declared inside loops and `if` blocks expire on exit |
| Heap Arrays | Supported | `int[] arr = { ... }` and `new int[N]` with reference aliasing |
| Static Methods & Recursion | Supported | Call stack pushes, parameter binding, returns, and stack unwinding |
| Arbitrary Classes / OOP | Future Roadmap | User-defined custom classes (`class Person`) are slated for next release |
| Java Standard Library | Documented Subset | `Scanner` and `System.out` are natively supported |
