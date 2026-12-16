/** Control plane: every open task and sub-task grouped by what it needs from you, with a message box, the pending request or the next workflow step on each. */
export default function setup(sdk) {
  const { React, ui } = sdk;
  const h = React.createElement;
  const groups = [
    { id: "waiting", title: "Needs your answer", tone: "text-wait" },
    { id: "failed", title: "Failed", tone: "text-bad" },
    { id: "paused", title: "Workflow paused", tone: "text-wait" },
    { id: "idle", title: "Waiting for a message", tone: "text-muted-foreground" },
    { id: "running", title: "Running", tone: "text-ok" },
    { id: "done", title: "Done", tone: "text-muted-foreground" },
  ];

  const openTasks = (node) => (node?.children ?? []).filter((c) => c.kind === "task" && c.status !== "archived");
  const sessionsOf = (node) => node.children.filter((c) => c.kind === "session" && c.status !== "done");

  function groupOf(node) {
    const statuses = sessionsOf(node).map((s) => s.status);
    const { status, workflow } = node.fields;
    if (statuses.includes("waiting")) return "waiting";
    if (statuses.some((s) => ["queued", "starting", "running"].includes(s))) return "running";
    if (status === "done") return "done";
    if (statuses.at(-1) === "failed") return "failed";
    if (workflow?.status === "waiting" && workflow.task === node.addr) return "paused";
    return "idle";
  }

  function useLastNode(addr, depth) {
    const node = sdk.useNode(addr, depth);
    const last = React.useRef(null);
    if (node) last.current = node;
    return last.current;
  }

  function TaskWatch({ addr, project, trail, report }) {
    const node = useLastNode(addr, 1);
    const open = node && node.fields.status !== "archived";
    React.useEffect(() => report(addr, open ? { node, project, trail } : null), [node, project, trail]);
    React.useEffect(() => () => report(addr, null), []);
    if (!open) return null;
    return openTasks(node).map((t) => h(TaskWatch, { key: t.addr, addr: t.addr, project, trail: `${trail} › ${node.title}`, report }));
  }

  function ProjectWatch({ project, report }) {
    const own = useLastNode(project.addr, 1);
    const tasks = new Map([...(project.children ?? []), ...(own?.children ?? [])].map((c) => [c.addr, c]));
    return openTasks({ children: [...tasks.values()] }).map((t) =>
      h(TaskWatch, { key: t.addr, addr: t.addr, project, trail: project.title, report }));
  }

  function Question({ question, options = [], multiSelect }) {
    return h("div", { className: "grid grid-cols-1 gap-1" },
      h("p", { className: "font-medium" }, question),
      multiSelect && h("p", { className: "text-[11px] text-muted-foreground" }, "Several answers allowed"),
      h("ul", { className: "grid gap-1 pl-4" },
        options.map((o) => h("li", { key: o.label }, o.label,
          o.description && h("span", { className: "text-muted-foreground" }, ` · ${o.description}`)))));
  }

  function Approval({ tool, description, input }) {
    if (tool === "AskUserQuestion") {
      return h("div", { className: "grid grid-cols-1 gap-2" },
        h(ui.Badge, { className: "justify-self-start text-wait" }, "Question"),
        (input?.questions ?? []).map((q) => h(Question, { key: q.question, ...q })));
    }
    return h("div", { className: "grid grid-cols-1 gap-1" },
      h("div", { className: "flex items-center gap-2" },
        h(ui.Badge, { className: "text-wait" }, "Approval"),
        h("span", { className: "min-w-0 truncate font-mono", title: tool }, tool)),
      description && h("p", { className: "text-muted-foreground" }, description),
      h("pre", { className: "max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 font-mono text-[11px]" },
        input?.command ?? JSON.stringify(input, null, 2)));
  }

  function Request({ session, task }) {
    const approvals = useLastNode(session.addr, 0)?.fields.approvals ?? [];
    return h("div", { className: "grid grid-cols-1 gap-2 text-[12px]" },
      approvals.map((a) => h(Approval, { key: a.id, ...a })),
      h(ui.Button, { size: "sm", className: "justify-self-start", title: session.title, onClick: () => sdk.focus(session.addr, task) }, "Open session"));
  }

  function SessionError({ session }) {
    const error = useLastNode(session.addr, 0)?.fields.error;
    return error ? h("p", { className: "max-h-48 overflow-auto whitespace-pre-wrap break-words text-[12px] text-bad" }, error) : null;
  }

  function Card({ node, trail, group }) {
    const [text, setText] = React.useState("");
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const sessions = sessionsOf(node);
    const latest = sessions.at(-1);
    const canMessage = !["waiting", "running"].includes(group) && (latest || node.fields.status === "active");
    const placeholder = latest ? `Message ${latest.title}…` : "Start a session…";

    const act = async (op) => {
      setBusy(true);
      const [result] = await sdk.do([op]);
      setBusy(false);
      setError(result.ok ? null : result.message);
      return result.ok;
    };
    const send = async (e) => {
      e.preventDefault();
      const message = text.trim();
      if (!message || busy) return;
      const sent = await act(latest
        ? { target: latest.addr, action: "say", args: { text: message } }
        : { target: node.addr, action: "start-session", args: { prompt: message } });
      if (sent) setText("");
    };

    return h(ui.Card, { className: "grid grid-cols-1 gap-2 p-2" },
      h("button", { type: "button", className: "grid grid-cols-1 min-w-0 rounded-md text-left hover:bg-muted", onClick: () => sdk.focus(node.addr) },
        h("span", { className: "truncate", title: node.title }, node.title),
        h("span", { className: "truncate text-[11px] text-muted-foreground", title: trail }, trail)),
      group === "waiting" && sessions.filter((s) => s.status === "waiting").map((s) => h(Request, { key: s.addr, session: s, task: node.addr })),
      group === "failed" && h(SessionError, { key: latest.addr, session: latest }),
      group === "paused" && h(ui.Button, { size: "sm", className: "justify-self-start", disabled: busy, onClick: () => act({ target: node.addr, action: "next-step" }) },
        `Start ${node.fields.workflow.next}`),
      canMessage && h("form", { className: "flex gap-2", onSubmit: send },
        h(ui.Input, { className: "min-w-0 flex-1", value: text, placeholder, "aria-label": `${placeholder} (${node.title})`, onChange: (e) => setText(e.target.value) }),
        h(ui.Button, { type: "submit", size: "sm", variant: "secondary", disabled: busy || !text.trim() }, "Send")),
      error && h("p", { className: "text-[12px] text-bad" }, error));
  }

  function ControlPlane() {
    const app = useLastNode("app", 2);
    const [entries, setEntries] = React.useState({});
    const [filter, setFilter] = React.useState("");
    const report = React.useCallback((addr, entry) => setEntries(({ [addr]: _, ...rest }) => (entry ? { ...rest, [addr]: entry } : rest)), []);
    const projects = (app?.children ?? []).filter((c) => c.kind === "project");
    const cards = Object.values(entries)
      .filter((e) => !filter || e.project.addr === filter)
      .map((e) => ({ ...e, group: groupOf(e.node) }))
      .sort((a, b) => a.project.title.localeCompare(b.project.title) || a.node.addr.localeCompare(b.node.addr));

    return h("div", { className: "flex h-full flex-col gap-3 bg-card p-3" },
      projects.map((p) => h(ProjectWatch, { key: p.addr, project: p, report })),
      h("div", { className: "flex items-center gap-2" },
        h("span", { className: "text-muted-foreground" }, "Control plane"),
        h(ui.NativeSelect, { className: "ml-auto", value: filter, "aria-label": "Project", onChange: (e) => setFilter(e.target.value) },
          h("option", { value: "" }, "All projects"),
          projects.map((p) => h("option", { key: p.addr, value: p.addr }, p.title)))),
      !cards.length && h("p", { className: "text-muted-foreground" }, app ? "No open tasks." : "Loading…"),
      h(ui.ScrollArea, { className: "min-h-0 flex-1" },
        h("div", { className: "grid grid-cols-1 gap-2" },
          groups.flatMap(({ id, title, tone }) => {
            const members = cards.filter((c) => c.group === id);
            return members.length
              ? [h("h3", { key: id, className: `text-[11px] ${tone}` }, `${title} · ${members.length}`), ...members.map((c) => h(Card, { key: c.node.addr, ...c }))]
              : [];
          }))));
  }

  sdk.registerPanel({ id: "control-plane", title: "Control plane", icon: "RadioTower", component: ControlPlane });
  sdk.registerCommand({ id: "control-plane.show", title: "Show the control plane", run: () => sdk.openPanel("control-plane") });
}
