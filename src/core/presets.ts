// Ready-made roadmaps, written for Sapien. Each lesson is one sitting with one outcome,
// like the ones the guide draws, so a preset can be taken as is or tailored in chat.
import type { RoadmapLesson } from "./types";

export interface Preset {
  id: string;
  group: "Roles" | "Skills";
  title: string;
  /** The destination, in one sentence. */
  goal: string;
  /** What the learner should already have. */
  assumes: string;
  lessons: RoadmapLesson[];
}

/** [id, title, goal, topics, requires?]. A lesson builds on the one before it unless it says otherwise. */
type Row = [string, string, string, string[], string[]?];

function preset(info: Omit<Preset, "lessons">, stages: [string, Row[]][]): Preset {
  const lessons: RoadmapLesson[] = [];
  for (const [stage, rows] of stages)
    for (const [id, title, goal, topics, requires] of rows) {
      const previous = lessons.at(-1)?.id;
      lessons.push({ id, title, goal, topics, stage, requires: requires ?? (previous ? [previous] : []) });
    }
  return { ...info, lessons };
}

export const PRESETS: Preset[] = [
  preset(
    { id: "frontend", group: "Roles", title: "Frontend developer", goal: "Build, test and ship an accessible, interactive web application.", assumes: "Comfortable using a computer; no programming needed." },
    [
      ["The web page", [
        ["how-web-works", "How a page reaches you", "Explain what happens between typing an address and seeing the page.", ["URLs and DNS", "HTTP requests", "How a browser renders"]],
        ["html", "Structure with HTML", "Mark up a page with elements that say what each part is.", ["Semantic elements", "Forms and inputs", "Links and media"]],
        ["css-box", "Styling and the box model", "Predict how selectors and spacing rules change what is drawn.", ["Selectors", "Cascade and specificity", "Margin, border, padding"]],
        ["css-layout", "Layout that adapts", "Arrange a page with flexbox and grid so it works on phones and desktops.", ["Flexbox", "Grid", "Media queries"]],
      ]],
      ["Behaviour", [
        ["js-basics", "JavaScript fundamentals", "Write functions that work with values, arrays and objects.", ["Types and variables", "Functions", "Arrays and objects"]],
        ["dom-events", "The DOM and events", "Change a page in response to what the user does.", ["Finding elements", "Updating the page", "Event handling"]],
        ["async", "Asynchronous requests", "Fetch data from a server and handle waiting and failure.", ["Promises", "fetch", "Loading and error states"]],
      ]],
      ["Applications", [
        ["components", "Components and state", "Describe an interface as components whose output follows from state.", ["Props", "State", "Rendering lists"]],
        ["data-flow", "Data flow between components", "Decide where state belongs and pass it where it is needed.", ["Lifting state", "Context", "Derived values"]],
        ["types", "Types with TypeScript", "Use types to catch mistakes before the code runs.", ["Annotations", "Narrowing", "Typing props"]],
      ]],
      ["Shipping", [
        ["accessibility", "Accessibility", "Make an interface usable by keyboard and screen reader.", ["Keyboard focus", "Labels and roles", "Colour contrast"], ["css-layout", "dom-events"]],
        ["testing", "Testing the interface", "Write tests that check what a user sees and does.", ["Unit tests", "Component tests", "End-to-end tests"], ["data-flow"]],
        ["performance", "Performance and deployment", "Find what makes a page slow, fix it and publish the site.", ["Loading cost", "Bundling", "Hosting"], ["testing"]],
      ]],
    ],
  ),
  preset(
    { id: "backend", group: "Roles", title: "Backend developer", goal: "Design, build and run a web service that stores data safely.", assumes: "Can write simple programs in some language." },
    [
      ["Foundations", [
        ["http", "HTTP requests and responses", "Read a request and a response and say what each part is for.", ["Methods", "Status codes", "Headers"]],
        ["server", "Your first server", "Handle routes and return the right status codes and data.", ["Routing", "Reading input", "Validating data"]],
        ["api-design", "Designing an API", "Choose resources, methods and errors that clients can predict.", ["Resources", "Error shapes", "Pagination"]],
      ]],
      ["Data", [
        ["relational", "Relational data and SQL", "Model data as tables and query across them.", ["Tables and keys", "Joins", "Schema design"]],
        ["transactions", "Constraints and transactions", "Keep data correct when things fail or happen at once.", ["Constraints", "Atomicity", "Isolation"]],
        ["indexes", "Indexes and query cost", "Explain why a query is slow and which index would help.", ["B-trees", "Query plans", "Composite indexes"]],
      ]],
      ["Safety", [
        ["auth", "Authentication and sessions", "Verify who is calling and keep them signed in safely.", ["Password hashing", "Cookies and tokens", "Roles and permissions"], ["api-design", "relational"]],
        ["security", "Common attacks", "Spot injection and broken access control, and prevent them.", ["Injection", "Access control", "Secrets handling"]],
        ["testing", "Testing a service", "Test behaviour through the API, including failure cases.", ["Integration tests", "Test data", "Failure cases"]],
      ]],
      ["Production", [
        ["caching", "Caching", "Decide what to cache and how stale it may be.", ["Cache keys", "Expiry", "Invalidation"], ["indexes", "testing"]],
        ["queues", "Background work and queues", "Move slow work out of requests and make retries safe.", ["Workers", "Retries", "Idempotency"]],
        ["operating", "Deploying and observing", "Ship the service and use logs and metrics to find faults.", ["Configuration", "Logs", "Metrics"]],
      ]],
    ],
  ),
  preset(
    { id: "data-analyst", group: "Roles", title: "Data analyst", goal: "Answer a real question from data and present the answer honestly.", assumes: "Basic arithmetic and spreadsheets." },
    [
      ["Looking at data", [
        ["questions", "Framing a question", "Turn a vague question into something data could answer.", ["Who decides what", "Measurable terms", "Scope"]],
        ["tables", "Tidy tables and spreadsheets", "Organise, filter and summarise data in a table.", ["One row per record", "Filtering", "Pivot tables"]],
        ["summaries", "Averages and spread", "Choose summaries that describe a dataset without misleading.", ["Mean and median", "Variance", "Outliers"]],
      ]],
      ["Getting data", [
        ["sql-select", "Querying with SQL", "Select, filter and group rows from a database.", ["WHERE", "GROUP BY", "Sorting"]],
        ["sql-joins", "Joining tables", "Combine tables without losing or duplicating rows.", ["Inner and outer", "Keys", "Fan-out"]],
        ["cleaning", "Cleaning data", "Find missing, duplicated and impossible values and decide what to do.", ["Missing values", "Duplicates", "Validity checks"]],
      ]],
      ["Drawing conclusions", [
        ["charts", "Charts that read correctly", "Pick a chart for the comparison and avoid distorting it.", ["Comparisons", "Axes and scales", "Labelling"], ["summaries", "cleaning"]],
        ["sampling", "Samples and uncertainty", "Say how far a number from a sample can be trusted.", ["Bias", "Standard error", "Confidence intervals"]],
        ["testing-differences", "Is the difference real?", "Interpret an A/B test and what its p-value does not say.", ["Null hypothesis", "p-values", "Effect size"]],
        ["causation", "Correlation and causes", "Name other explanations for a pattern and how to check them.", ["Confounders", "Selection effects", "Experiments"]],
        ["reporting", "Telling the result", "Write up a finding with its evidence and limits.", ["Lead with the answer", "Evidence", "Limits"]],
      ]],
    ],
  ),
  preset(
    { id: "machine-learning", group: "Roles", title: "Machine learning engineer", goal: "Train, evaluate and deploy a model, and explain why it works or fails.", assumes: "Python basics and school algebra." },
    [
      ["Maths you need", [
        ["vectors", "Vectors and matrices", "Read data and weighted sums as matrix operations.", ["Dot product", "Matrix multiplication", "Shapes"]],
        ["derivatives", "Derivatives and gradients", "Say which way to move inputs to lower a function.", ["Slopes", "Partial derivatives", "Gradient"]],
        ["probability", "Probability basics", "Work with distributions, expectation and conditional probability.", ["Random variables", "Expectation", "Bayes' rule"]],
      ]],
      ["Learning from data", [
        ["linear-regression", "Linear regression", "Fit a line by minimising a loss.", ["Squared error", "Gradient descent", "Learning rate"]],
        ["classification", "Classification", "Turn a score into probabilities and a decision.", ["Logistic function", "Cross-entropy", "Thresholds"]],
        ["generalisation", "Overfitting and validation", "Estimate how a model will do on data it has not seen.", ["Train, validation, test", "Regularisation", "Leakage"]],
        ["metrics", "Choosing a metric", "Pick a measure that matches the cost of each mistake.", ["Precision and recall", "ROC curves", "Class imbalance"]],
        ["trees", "Trees and ensembles", "Explain when combining weak models beats one strong one.", ["Splits", "Random forests", "Boosting"]],
      ]],
      ["Neural networks", [
        ["networks", "Layers and activations", "Compute a network's output and say why activations matter.", ["Neurons", "Layers", "ReLU and softmax"]],
        ["backprop", "Backpropagation", "Work out each weight's gradient by the chain rule.", ["Chain rule", "Computation graph", "Weight updates"]],
        ["training", "Training in practice", "Diagnose a training run from its loss curves.", ["Batches", "Optimisers", "Loss curves"]],
      ]],
      ["In production", [
        ["features", "Data pipelines", "Prepare features the same way in training and in use.", ["Encoding", "Scaling", "Reproducibility"], ["metrics"]],
        ["serving", "Serving and monitoring", "Deploy a model and detect when the world has drifted from it.", ["Batch or online", "Drift", "Retraining"], ["training", "features"]],
      ]],
    ],
  ),
  preset(
    { id: "ai-engineer", group: "Roles", title: "AI application engineer", goal: "Build a reliable product feature on top of a language model.", assumes: "Can write programs and call a web API." },
    [
      ["The model", [
        ["tokens", "How a language model writes", "Explain tokens, context and sampling, and what follows for cost.", ["Tokenisation", "Context window", "Temperature"]],
        ["prompting", "Instructions that work", "Write a prompt with the context a model needs and test changes.", ["Context", "Examples", "Iterating on tests"]],
        ["structured", "Structured output", "Get data a program can parse, and validate it.", ["Schemas", "Validation", "Retries"]],
      ]],
      ["Knowledge and action", [
        ["embeddings", "Embeddings and search", "Find related text by meaning.", ["Vectors", "Similarity", "Vector search"]],
        ["retrieval", "Retrieval-augmented answers", "Ground answers in your documents and cite them.", ["Chunking", "Ranking", "Citations"]],
        ["tools", "Tool use", "Let a model call functions and handle the results safely.", ["Tool definitions", "Execution", "Error results"], ["structured"]],
        ["agents", "Agent loops", "Decide when a task needs a loop and how to bound it.", ["Planning", "Stopping rules", "Context growth"]],
      ]],
      ["Making it reliable", [
        ["evals", "Evaluations", "Build a test set and measure whether a change helped.", ["Test sets", "Graders", "Regressions"], ["retrieval", "agents"]],
        ["safety", "Prompt injection and safeguards", "Treat untrusted text as data and limit what can go wrong.", ["Untrusted input", "Least privilege", "Human approval"]],
        ["cost-latency", "Cost and latency", "Use caching, streaming and model choice to meet a budget.", ["Prompt caching", "Streaming", "Model choice"]],
      ]],
    ],
  ),
  preset(
    { id: "devops", group: "Roles", title: "DevOps engineer", goal: "Take a service from source code to a monitored, repeatable deployment.", assumes: "Some programming and a little command line." },
    [
      ["The machine", [
        ["linux", "Linux and processes", "Inspect processes, files and permissions from the shell.", ["Processes", "Permissions", "Services"]],
        ["scripting", "Shell scripting", "Automate a repetitive task with a script that fails safely.", ["Pipes", "Exit codes", "Safe defaults"]],
        ["networking", "Networking essentials", "Trace a request through DNS, ports and firewalls.", ["DNS", "Ports and TCP", "Firewalls"]],
      ]],
      ["Delivery", [
        ["git", "Version control workflow", "Branch, review and merge without losing work.", ["Branching", "Code review", "Merge or rebase"]],
        ["ci", "Continuous integration", "Run build and tests automatically on every change.", ["Pipelines", "Automated tests", "Build artifacts"]],
        ["containers", "Containers", "Package an application so it runs the same everywhere.", ["Images", "Layers", "Volumes"]],
        ["orchestration", "Orchestration", "Run many containers that restart, scale and find each other.", ["Scheduling", "Health checks", "Service discovery"]],
      ]],
      ["Running it", [
        ["iac", "Infrastructure as code", "Describe servers in files and change them predictably.", ["Declarative config", "State", "Drift"]],
        ["releases", "Safe releases", "Roll out gradually and roll back quickly.", ["Rolling updates", "Canaries", "Rollback"]],
        ["observability", "Metrics, logs and traces", "Find the cause of a fault from what the system reports.", ["Metrics", "Structured logs", "Traces"]],
        ["incidents", "Reliability and incidents", "Set a reliability target and respond when it is missed.", ["Service objectives", "Alerting", "Post-incident review"]],
      ]],
    ],
  ),
  preset(
    { id: "python", group: "Skills", title: "Python", goal: "Write small, tested Python programs that solve your own problems.", assumes: "No programming needed." },
    [
      ["Basics", [
        ["values", "Values and variables", "Predict what simple expressions and assignments do.", ["Numbers and strings", "Assignment", "Expressions"]],
        ["control", "Decisions and loops", "Make a program choose and repeat.", ["if and else", "for and while", "Boolean logic"]],
        ["functions", "Functions", "Split a problem into functions with clear inputs and outputs.", ["Parameters", "Return values", "Scope"]],
        ["collections", "Lists, dictionaries and sets", "Pick the right container for a job.", ["Lists", "Dictionaries", "Sets"]],
      ]],
      ["Real programs", [
        ["files-errors", "Files and errors", "Read and write files and handle what goes wrong.", ["Reading and writing", "Exceptions", "with blocks"]],
        ["modules", "Modules and packages", "Organise code and use libraries.", ["import", "Virtual environments", "pip"]],
        ["classes", "Classes and objects", "Bundle data with the behaviour that uses it.", ["Attributes", "Methods", "Inheritance"], ["functions", "collections"]],
        ["iterators", "Comprehensions and generators", "Process sequences concisely and lazily.", ["Comprehensions", "yield", "Lazy evaluation"]],
        ["testing", "Testing", "Write tests that catch a broken function.", ["assert", "pytest", "Fixtures"], ["modules"]],
      ]],
    ],
  ),
  preset(
    { id: "javascript", group: "Skills", title: "JavaScript", goal: "Understand how JavaScript behaves, including the surprising parts.", assumes: "Some programming helps." },
    [
      ["The language", [
        ["values", "Values and types", "Predict comparisons and type conversions.", ["Primitives", "Equality", "Coercion"]],
        ["functions", "Functions and scope", "Say which variable a name refers to.", ["Declarations", "Arrow functions", "Lexical scope"]],
        ["closures", "Closures", "Explain how a function remembers its surroundings.", ["Captured variables", "Factories", "Loop pitfalls"]],
        ["objects", "Objects and references", "Predict when two names share one object.", ["Mutation", "Copying", "Destructuring"]],
        ["prototypes", "Prototypes and this", "Work out where a property or method comes from.", ["Prototype chain", "Binding this", "Classes"]],
        ["arrays", "Array methods", "Transform data with map, filter and reduce.", ["map", "filter", "reduce"], ["closures"]],
      ]],
      ["Time", [
        ["event-loop", "The event loop", "Predict the order in which callbacks run.", ["Call stack", "Task queue", "Microtasks"]],
        ["promises", "Promises and async/await", "Write asynchronous code that handles errors.", ["Chaining", "async and await", "Error handling"]],
        ["modules", "Modules", "Split a program into files with clear exports.", ["import and export", "Default or named", "Dependencies"]],
      ]],
    ],
  ),
  preset(
    { id: "sql", group: "Skills", title: "SQL and databases", goal: "Design a small database and answer questions from it with confidence.", assumes: "No programming needed." },
    [
      ["Asking questions", [
        ["tables", "Tables, rows and keys", "Explain how related facts are split across tables.", ["Rows and columns", "Primary keys", "Foreign keys"]],
        ["select", "Selecting and filtering", "Get exactly the rows and columns you want.", ["SELECT", "WHERE", "ORDER BY"]],
        ["nulls", "Missing values", "Predict how NULL affects conditions and results.", ["Three-valued logic", "IS NULL", "COALESCE"]],
        ["joins", "Joins", "Combine tables and predict the number of rows.", ["Inner", "Left and full", "Self-joins"]],
        ["groups", "Grouping and totals", "Summarise rows by category.", ["Aggregates", "GROUP BY", "HAVING"]],
        ["subqueries", "Subqueries and CTEs", "Build a query in readable steps.", ["Subqueries", "WITH clauses", "EXISTS"]],
        ["windows", "Window functions", "Rank and compare rows without collapsing them.", ["OVER", "PARTITION BY", "Ranking"]],
      ]],
      ["Designing", [
        ["modelling", "Normalisation", "Design tables that cannot contradict themselves.", ["Redundancy", "Normal forms", "Relationships"], ["joins"]],
        ["transactions", "Transactions", "Keep changes all-or-nothing under concurrent use.", ["COMMIT and ROLLBACK", "Isolation levels", "Locks"]],
        ["indexes", "Indexes and query plans", "Make a slow query faster and say why it worked.", ["Index choice", "EXPLAIN", "Write cost"]],
      ]],
    ],
  ),
  preset(
    { id: "git", group: "Skills", title: "Git", goal: "Use Git without fear, including recovering from mistakes.", assumes: "Can open a terminal." },
    [
      ["The model", [
        ["snapshots", "Commits are snapshots", "Explain what a commit records and what the staging area holds.", ["Working tree", "Staging area", "Commits"]],
        ["history", "Reading history", "Find what changed, when and why.", ["log", "diff", "blame"]],
        ["branches", "Branches are pointers", "Predict what moves when you commit or switch.", ["HEAD", "Switching", "Tags"]],
        ["merging", "Merging and conflicts", "Combine two lines of work and resolve conflicts.", ["Fast-forward", "Merge commits", "Conflict markers"]],
      ]],
      ["Working with others", [
        ["remotes", "Remotes, fetch and push", "Keep your copy and a shared one in step.", ["clone", "fetch and pull", "push"]],
        ["review", "Pull requests", "Prepare a change that is easy to review.", ["Small changes", "Commit messages", "Feedback"]],
        ["rewriting", "Rebasing and rewriting", "Tidy history and know when not to.", ["rebase", "Amending", "Shared history"]],
        ["recovery", "Undoing and recovering", "Choose between restore, reset and revert, and find lost commits.", ["restore", "reset and revert", "reflog"]],
      ]],
    ],
  ),
  preset(
    { id: "algorithms", group: "Skills", title: "Data structures and algorithms", goal: "Choose and justify a data structure and algorithm for a new problem.", assumes: "Can write functions and loops." },
    [
      ["Tools", [
        ["complexity", "Measuring cost", "Estimate how running time grows with input size.", ["Big O", "Time and space", "Worst case"]],
        ["arrays", "Arrays and linked lists", "Explain which operations are cheap in each.", ["Indexing", "Insertion", "Pointers"]],
        ["stacks-queues", "Stacks and queues", "Recognise problems that need last-in or first-in order.", ["LIFO", "FIFO", "Deques"]],
        ["hashing", "Hash tables", "Explain how lookup stays fast and when it does not.", ["Hash functions", "Collisions", "Resizing"]],
      ]],
      ["Techniques", [
        ["recursion", "Recursion", "Solve a problem by solving smaller copies of it.", ["Base case", "Call stack", "Divide and conquer"]],
        ["sorting-search", "Sorting and binary search", "Use order to cut down the work.", ["Merge sort", "Quicksort", "Binary search"]],
        ["trees", "Trees and heaps", "Keep data searchable or prioritised as it changes.", ["Search trees", "Balance", "Heaps"]],
        ["graphs", "Graphs and traversal", "Model connections and search them breadth- or depth-first.", ["Representations", "BFS", "DFS"]],
        ["shortest-paths", "Shortest paths", "Find the cheapest route and say why the method is right.", ["Relaxation", "Dijkstra", "Negative edges"]],
        ["greedy", "Greedy choices", "Tell when taking the best step now is safe.", ["Exchange argument", "Interval scheduling", "Counterexamples"], ["sorting-search"]],
        ["dynamic", "Dynamic programming", "Reuse answers to overlapping subproblems.", ["Memoisation", "Tabulation", "State design"], ["recursion", "greedy"]],
      ]],
    ],
  ),
  preset(
    { id: "system-design", group: "Skills", title: "System design", goal: "Design a service for large scale and defend its trade-offs.", assumes: "Has built a web application with a database." },
    [
      ["Building blocks", [
        ["requirements", "Requirements and estimates", "Estimate traffic and storage and say what matters most.", ["Functional needs", "Traffic estimates", "Latency targets"]],
        ["scaling", "Load balancing", "Spread work across machines that hold no state.", ["Stateless services", "Balancing strategies", "Health checks"]],
        ["caching", "Caches", "Place a cache and handle invalidation.", ["Cache-aside", "Eviction", "CDNs"]],
        ["replication", "Replication", "Explain the staleness that copies of data introduce.", ["Leader and followers", "Replication lag", "Failover"]],
        ["partitioning", "Partitioning", "Split data so no single machine holds it all.", ["Shard keys", "Hot spots", "Rebalancing"]],
      ]],
      ["Trade-offs", [
        ["consistency", "Consistency and availability", "Say what a system gives up when the network splits.", ["CAP", "Quorums", "Eventual consistency"]],
        ["messaging", "Queues and events", "Decouple services and survive duplicate messages.", ["Queues and logs", "Delivery guarantees", "Idempotency"]],
        ["failures", "Designing for failure", "Use timeouts, retries and limits without making outages worse.", ["Timeouts", "Backoff", "Circuit breakers"]],
        ["case-study", "A full design", "Design one system end to end and justify each choice.", ["Data model", "API", "Bottlenecks"]],
      ]],
    ],
  ),
];

export const presetById = (id: string) => PRESETS.find((p) => p.id === id);
