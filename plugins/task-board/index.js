/** Task board: a kanban of every task and sub-task across projects, in columns by workflow step or status. */
export default function setup(sdk) {
  const { React, ui } = sdk;
  const h = React.createElement;
  const checkTone = { success: "text-ok", failure: "text-bad", pending: "text-wait" };

  async function load(task, project) {
    const node = await sdk.get(task.addr);
    const subtasks = node.children.filter((c) => c.kind === "task" && c.status !== "archived");
    const nested = await Promise.all(subtasks.map((s) => load(s, project)));
    return [{ node, project }, ...nested.flat()];
  }

  const running = (node) => node.fields.workflow?.status === "running";
  const column = (node) => (running(node) ? node.fields.workflow.step : node.fields.status);

  function columnsOf(cards) {
    const names = cards.flatMap(({ node }) => [...(running(node) ? node.fields.workflow.steps.map((s) => s.name) : []), column(node)]);
    return [...new Set([...names, "active", "done"])].filter((name) => cards.some(({ node }) => column(node) === name));
  }

  function useCards(app) {
    const [cards, setCards] = React.useState(null);
    const [error, setError] = React.useState(null);
    React.useEffect(() => {
      if (!app) return;
      const refresh = () => {
        const roots = app.children
          .filter((p) => p.kind === "project")
          .flatMap((p) => (p.children ?? []).filter((t) => t.kind === "task" && t.status !== "archived").map((t) => load(t, p)));
        Promise.all(roots).then((all) => (setCards(all.flat()), setError(null)), (e) => setError(e.message));
      };
      refresh();
      const timer = setInterval(refresh, 10000);
      return () => clearInterval(timer);
    }, [app]);
    return { cards, error };
  }

  function SessionDot({ node }) {
    const sessions = node.children.filter((c) => c.kind === "session");
    if (!sessions.length) return null;
    const live = sessions.some((s) => s.status === "running");
    return h("span", { className: live ? "text-ok" : "text-muted-foreground", title: live ? "Session running" : "Session idle" }, "●");
  }

  function Pr({ pr }) {
    if (!pr) return null;
    return h(
      "span",
      { className: "flex items-center gap-1" },
      `#${pr.number}`,
      pr.checksState && h("span", { className: checkTone[pr.checksState] }, pr.checksState),
    );
  }

  function Card({ node, project }) {
    return h(
      "button",
      { className: "flex w-full flex-col gap-1 rounded-md border bg-card p-2 text-left hover:bg-muted", onClick: () => sdk.focus(node.addr) },
      h("span", { className: "flex items-center gap-2" },
        h("span", { className: "min-w-0 flex-1 truncate", title: node.title }, node.title),
        h(SessionDot, { node }),
      ),
      h("span", { className: "flex items-center gap-2 text-[11px] text-muted-foreground" },
        h("span", { className: "truncate" }, project.title),
        h("span", { className: "ml-auto" }, h(Pr, { pr: node.fields.pr })),
      ),
    );
  }

  function Column({ name, cards }) {
    return h(
      "div",
      { className: "flex w-60 shrink-0 flex-col gap-2" },
      h("h3", { className: "text-[11px] uppercase text-muted-foreground" }, `${name} · ${cards.length}`),
      h(ui.ScrollArea, { className: "min-h-0 flex-1" },
        h("div", { className: "flex flex-col gap-2 pr-2" }, cards.map((c) => h(Card, { key: c.node.addr, ...c }))),
      ),
    );
  }

  function TaskBoard() {
    const app = sdk.useNode("app", 2);
    const { cards, error } = useCards(app);
    const [project, setProject] = React.useState("");
    const projects = (app?.children ?? []).filter((c) => c.kind === "project");
    const shown = (cards ?? []).filter((c) => !project || c.project.addr === project);

    return h(
      "div",
      { className: "flex h-full flex-col gap-3 p-3" },
      h("div", { className: "flex items-center gap-2" },
        h("span", { className: "text-muted-foreground" }, "Task board"),
        h(ui.NativeSelect, { className: "ml-auto", value: project, "aria-label": "Project", onChange: (e) => setProject(e.target.value) },
          h("option", { value: "" }, "All projects"),
          projects.map((p) => h("option", { key: p.addr, value: p.addr }, p.title)),
        ),
      ),
      error && h("p", { className: "text-bad" }, error),
      !cards && !error && h("p", { className: "text-muted-foreground" }, "Loading…"),
      cards && !shown.length && h("p", { className: "text-muted-foreground" }, "No tasks."),
      h("div", { className: "flex min-h-0 flex-1 gap-3 overflow-x-auto" },
        columnsOf(shown).map((name) => h(Column, { key: name, name, cards: shown.filter((c) => column(c.node) === name) })),
      ),
    );
  }

  sdk.registerPanel({ id: "task-board", title: "Task board", icon: "KanbanSquare", component: TaskBoard });
  sdk.registerCommand({ id: "task-board.show", title: "Show the task board", run: () => sdk.openPanel("task-board") });
}
