/** Linear: lists your open Linear issues through its own Linear connection, shows the issue linked to the focused task, and starts a layer8 task from one. */
export default function setup(sdk) {
  const { React, ui, icons } = sdk;
  const h = React.createElement;
  const linear = sdk.connection?.();
  const issueFields = "id identifier title url branchName description state { name } team { name }";
  const detailFields = `id identifier title url description priorityLabel state { name type } assignee { name } project { name }
    cycle { number } labels { nodes { name } } comments(first: 10) { nodes { body createdAt user { name } } }`;
  const stateTone = { started: "text-wait", completed: "text-ok", canceled: "text-bad" };

  const linearId = (link) => link?.url?.match(/^https:\/\/linear\.app\/[^/]+\/issue\/([A-Z][A-Z0-9]*-\d+)/)?.[1] ?? null;

  async function gql(query, variables) {
    const res = await linear.fetch("/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.errors) throw new Error(body.errors?.[0]?.message ?? body.error ?? `Linear answered ${res.status}`);
    return body.data;
  }

  const myIssues = () =>
    gql(
      `{ viewer { name assignedIssues(first: 50, orderBy: updatedAt, filter: {state: {type: {nin: ["completed", "canceled"]}}}) { nodes { ${issueFields} } } } }`,
    ).then((d) => ({ viewer: d.viewer.name, issues: d.viewer.assignedIssues.nodes }));

  const search = (term) =>
    gql(`query($term: String!) { searchIssues(term: $term, first: 20) { nodes { ${issueFields} } } }`, { term }).then(
      (d) => d.searchIssues.nodes,
    );

  const issueDetail = (id) => gql(`query($id: String!) { issue(id: $id) { ${detailFields} } }`, { id }).then((d) => d.issue);

  const facts = (pairs) => pairs.filter(([, v]) => v).map(([k, v]) => `**${k}:** ${v}`).join(" · ");

  function ticket(issue) {
    const lines = [`# ${issue.identifier} ${issue.title}`, "", `- **Linear:** [${issue.identifier}](${issue.url})`,
      `- ${facts([["State", issue.state.name], ["Priority", issue.priorityLabel], ["Assignee", issue.assignee?.name]])}`];
    const more = facts([["Labels", issue.labels?.nodes.map((l) => l.name).join(", ")], ["Project", issue.project?.name], ["Cycle", issue.cycle?.number]]);
    if (more) lines.push(`- ${more}`);
    if (issue.description?.trim()) lines.push("", "## Description", "", issue.description.trim());
    const comments = issue.comments?.nodes ?? [];
    if (comments.length) lines.push("", "## Comments", ...comments.map((c) => `- **${c.user?.name ?? "Someone"}**, ${c.createdAt.slice(0, 10)}: ${c.body.trim()}`));
    return lines.join("\n") + "\n";
  }

  async function taskOf(addr) {
    if (addr?.startsWith("task:")) return addr;
    if (addr?.startsWith("artifact:")) return `task:${addr.slice("artifact:".length).split("/")[0]}`;
    if (addr?.startsWith("session:")) return (await sdk.get(addr, 0)).fields.task ?? null;
    return null;
  }

  async function linkedIssue(taskAddr) {
    const root = taskAddr.slice("task:".length).split("/")[0];
    const id = linearId((await sdk.get(taskAddr, 0)).fields.link) ?? (taskAddr === `task:${root}` ? null : linearId((await sdk.get(`task:${root}`, 0)).fields.link));
    return id && { root, id };
  }

  async function startTask(project, issue) {
    const [created] = await sdk.do([
      { target: project, action: "create-task", args: { title: issue.title, slug: issue.identifier, branch: issue.branchName || undefined } },
    ]);
    if (!created.ok) return sdk.notify(created.message, "error");
    const task = created.addr;
    await sdk.do([
      { target: task, action: "set-link", args: { url: issue.url, label: issue.identifier } },
      { target: `artifact:${task.slice("task:".length)}/01-ticket.md`, action: "write", args: { content: ticket(issue) } },
    ]);
    sdk.focus(task);
    sdk.notify(`Started ${task} from ${issue.identifier}`, "success");
  }

  function LinearLogo({ className }) {
    return h("svg", { className, viewBox: "0 0 24 24", width: 24, height: 24, fill: "currentColor", "aria-hidden": true },
      h("path", { d: "M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z" }));
  }

  function Connect({ state }) {
    const connecting = state === "connecting";
    const connect = () => linear.connect().catch((e) => sdk.notify(e.message, "error"));
    return h(
      "div",
      { className: "flex flex-col items-start gap-2 p-3" },
      h("p", { className: state === "reconnect" ? "text-wait" : "text-muted-foreground" },
        connecting ? "Finish signing in to Linear in your browser." : state === "reconnect" ? "Linear needs you to sign in again." : "Linear isn't connected."),
      h(ui.Button, { size: "sm", disabled: connecting, onClick: connect }, state === "reconnect" ? "Reconnect Linear" : "Connect Linear"),
    );
  }

  function Outdated() {
    return h("p", { className: "p-3 text-muted-foreground" }, "This plugin needs a layer8 version with connections. Update layer8 to use it.");
  }

  function Row({ issue, onStart }) {
    return h(
      "div",
      { className: "flex items-center gap-2 rounded-md px-1 py-0.5 hover:bg-muted" },
      h("span", { className: "shrink-0 font-mono text-[11px] text-muted-foreground" }, issue.identifier),
      h("span", { className: "min-w-0 flex-1 truncate", title: issue.title }, issue.title),
      h("span", { className: "shrink-0 text-[11px] text-muted-foreground" }, issue.state.name),
      h(ui.Button, { variant: "ghost", size: "icon-sm", title: "Start a task from this issue", onClick: () => onStart(issue) }, h(icons.Play)),
      h(ui.Button, { variant: "ghost", size: "icon-sm", title: "Open in Linear", onClick: () => sdk.openUrl(issue.url) }, h(icons.ExternalLink)),
    );
  }

  function LinkedIssue() {
    const focus = sdk.useFocus();
    const [issue, setIssue] = React.useState(null);
    const [error, setError] = React.useState(null);

    React.useEffect(() => {
      let live = true;
      setIssue(null);
      setError(null);
      taskOf(focus)
        .then((task) => task && linkedIssue(task))
        .then((linked) => linked && issueDetail(linked.id).then((detail) => {
          if (!live) return;
          setIssue(detail);
          sdk.do([{ target: `artifact:${linked.root}/01-ticket.md`, action: "write", args: { content: ticket(detail) } }])
            .then(([r]) => r.ok || sdk.notify(r.message, "error"));
        }))
        .catch((e) => live && setError(e.message));
      return () => { live = false; };
    }, [focus]);

    if (error) return h("p", { className: "text-bad" }, error);
    if (!issue) return null;
    return h(
      "div",
      { className: "grid gap-1 rounded-md border bg-card p-2" },
      h("div", { className: "flex items-center gap-2" },
        h("span", { className: "font-mono text-[11px] text-muted-foreground" }, issue.identifier),
        h("span", { className: "min-w-0 flex-1 truncate font-medium", title: issue.title }, issue.title),
        h(ui.Button, { variant: "ghost", size: "icon-sm", title: "Open in Linear", onClick: () => sdk.openUrl(issue.url) }, h(icons.ExternalLink)),
      ),
      h("p", { className: "text-[12px] text-muted-foreground" },
        h("span", { className: stateTone[issue.state.type] ?? "text-muted-foreground" }, issue.state.name),
        [issue.priorityLabel, issue.assignee?.name, issue.project?.name].filter(Boolean).map((v) => ` · ${v}`).join("")),
      issue.labels.nodes.length > 0 && h("div", { className: "flex flex-wrap gap-1" },
        issue.labels.nodes.map((l) => h(ui.Badge, { key: l.name, variant: "outline" }, l.name))),
      issue.description?.trim() && h("p", { className: "line-clamp-6 whitespace-pre-wrap text-[12px]" }, issue.description.trim()),
    );
  }

  function LinearBadge({ addr }) {
    const id = linearId(sdk.useNode(addr, 0)?.fields.link);
    if (!id) return null;
    const show = (e) => {
      e.stopPropagation();
      sdk.focus(addr);
      sdk.openPanel("linear");
    };
    return h("button", { type: "button", title: `Linear ${id}`, "aria-label": `Linear ${id}`, onClick: show },
      h(LinearLogo, { className: "size-3.5 text-muted-foreground" }));
  }

  function Linear() {
    const { state } = linear.use();
    const connected = state === "connected";
    const [mine, setMine] = React.useState(null);
    const [hits, setHits] = React.useState(null);
    const [query, setQuery] = React.useState("");
    const [error, setError] = React.useState(null);
    const [chosen, setChosen] = React.useState("");
    const projects = (sdk.useNode("app", 1)?.children ?? []).filter((c) => c.kind === "project");
    const project = chosen || projects[0]?.addr || "";

    React.useEffect(() => {
      if (!connected) return;
      setError(null);
      myIssues().then(setMine, (e) => setError(e.message));
    }, [connected]);

    const find = (e) => {
      e.preventDefault();
      if (!query.trim()) return setHits(null);
      search(query.trim()).then(setHits, (err) => setError(err.message));
    };

    if (!connected) return h(Connect, { state });
    const issues = hits ?? mine?.issues;
    return h(
      "div",
      { className: "flex h-full flex-col gap-2 overflow-auto p-3" },
      h("span", { className: "truncate text-muted-foreground" }, mine ? `Linear · ${mine.viewer}` : "Linear"),
      error && h("p", { className: "text-bad" }, error),
      h(LinkedIssue),
      h("label", { className: "grid gap-1 text-[12px] text-muted-foreground" }, "Start tasks in",
        h(ui.NativeSelect, { value: project, "aria-label": "Project", onChange: (e) => setChosen(e.target.value) },
          projects.map((p) => h("option", { key: p.addr, value: p.addr }, p.title)),
        ),
      ),
      h("form", { onSubmit: find },
        h(ui.Input, { value: query, placeholder: "Search issues ↵", "aria-label": "Search Linear issues", onChange: (e) => setQuery(e.target.value) }),
      ),
      h("h3", { className: "text-[11px] text-muted-foreground" }, hits ? `Results for “${query}”` : "My open issues"),
      !issues && !error && h("p", { className: "text-muted-foreground" }, "Loading…"),
      issues?.length === 0 && h("p", { className: "text-muted-foreground" }, "No issues."),
      issues?.map((issue) =>
        h(Row, { key: issue.id, issue, onStart: (i) => (project ? startTask(project, i) : sdk.notify("Add a project first", "warning")) }),
      ),
    );
  }

  sdk.registerPanel({ id: "linear", title: "Linear", icon: LinearLogo, component: linear ? Linear : Outdated, defaultPosition: "left" });
  sdk.registerCommand({ id: "linear.show", title: "Show Linear issues", run: () => sdk.openPanel("linear") });
  sdk.registerBadge?.({ id: "issue", title: "Linear issue", on: "task", component: LinearBadge });
}
