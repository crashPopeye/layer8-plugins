/** Review queue: your open pull requests and those awaiting your review; fix CI, fix comments or review one in a layer8 task. */
export default function setup(sdk) {
  const { React, ui, icons } = sdk;
  const h = React.createElement;
  const host = "task:review-queue-sync";
  const queueUrl = "https://github.com/pulls#";
  const cli = "/Applications/layer8.app/Contents/MacOS/layer8d";
  const busyStatuses = ["queued", "starting", "running", "waiting"];
  const checkTone = { success: "text-ok", failure: "text-bad", pending: "text-wait" };

  const query = `query {
  mine: search(query: "is:pr is:open archived:false author:@me", type: ISSUE, first: 50) { nodes { ...pr } }
  reviews: search(query: "is:pr is:open archived:false review-requested:@me", type: ISSUE, first: 50) { nodes { ...pr } }
}
fragment pr on PullRequest {
  number title url isDraft isCrossRepository headRefName baseRefName author { login } repository { nameWithOwner }
  reviewThreads(first: 100) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
}`;
  const compact = `def pr: {number, title, url, draft: .isDraft, fork: .isCrossRepository, head: .headRefName, base: .baseRefName,
  author: (.author.login // "ghost"), repo: .repository.nameWithOwner,
  unresolvedThreads: ([.reviewThreads.nodes[] | select(.isResolved | not)] | length),
  checksState: ({SUCCESS: "success", FAILURE: "failure", ERROR: "failure", PENDING: "pending", EXPECTED: "pending"}[.commits.nodes[0].commit.statusCheckRollup.state // ""] // "")};
.data | {syncedAt: (now | todate), origins: env.ORIGINS, mine: [.mine.nodes[] | pr], reviews: [.reviews.nodes[] | pr]} | tojson | @uri`;

  const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;

  const syncCommand = (projects) => `export ORIGINS="$(
${projects.map((p) => `echo ${quote(p.addr)} "$(git -C ${quote(p.fields.path)} remote get-url origin 2>/dev/null)"`).join("\n")}
)"
queue="$(gh api graphql -f query=${quote(query)} --jq ${quote(compact)})" &&
"$(command -v layer8 || echo ${cli})" do ${host} set-link label="GitHub pull requests" url="${queueUrl}$queue" >/dev/null && echo done`;

  const syncPrompt = (projects) =>
    `Run this command once, exactly as written. Run nothing else. Reply with only its output.\n\n\`\`\`sh\n${syncCommand(projects)}\n\`\`\``;

  function readQueue(node) {
    const url = node?.fields.link?.url;
    return url?.startsWith(queueUrl) ? JSON.parse(decodeURIComponent(url.slice(queueUrl.length))) : null;
  }

  const latestSession = (node) => node?.children.filter((c) => c.kind === "session").at(-1);

  const onHead = (pr) => ({ title: pr.title, base: pr.head, branch: pr.head });
  const forReview = (pr) => ({ title: `Review #${pr.number} ${pr.title}` });
  const fixPrompt = (pr) =>
    `PR #${pr.number} (${pr.url}). First run git fetch origin, then git merge --ff-only origin/${pr.head}. If the push action isn't listed, push with git push origin HEAD:${pr.head}.`;

  const fixCI = { label: "Fix CI", list: "mine", skill: "layer8:fix-ci", prompt: fixPrompt, task: onHead, needsHead: true };
  const fixComments = { label: "Fix comments", list: "mine", skill: "layer8:address-comments", prompt: fixPrompt, task: onHead, needsHead: true };
  const review = { label: "Review", list: "reviews", skill: "code-review", prompt: (pr) => String(pr.number), task: forReview };

  const fixesFor = (pr) => [pr.checksState === "failure" && fixCI, pr.unresolvedThreads > 0 && fixComments].filter(Boolean);

  function blocked(pr, shortcut) {
    if (!pr.project) return `Add ${pr.repo} as a layer8 project first`;
    if (pr.fork && shortcut.needsHead) return "This pull request comes from a fork, so its branch isn't on origin";
    return null;
  }

  const threads = (count) => `${count} open thread${count === 1 ? "" : "s"}`;

  const ticket = (pr) =>
    [
      `# #${pr.number} ${pr.title}`,
      "",
      `- **Pull request:** [${pr.repo}#${pr.number}](${pr.url})`,
      `- **Author:** ${pr.author}`,
      `- **Branch:** \`${pr.head}\` into \`${pr.base}\``,
      `- **Checks:** ${pr.checksState || "none"}`,
      `- **Review:** ${threads(pr.unresolvedThreads)}`,
      "",
    ].join("\n");

  async function act(target, action, args) {
    const [result] = await sdk.do([{ target, action, args }]);
    if (!result.ok) throw new Error(result.message ?? `${action} failed on ${target}`);
    return result.addr;
  }

  async function openHost() {
    const node = await sdk.get(host).catch((e) => {
      if (!e.message.startsWith("not found")) throw e;
    });
    if (!node) await act("app", "quick-task", { title: "Review queue sync", slug: host.slice("task:".length) });
    else await reuseTask(host);
    return sdk.get(host);
  }

  async function sync() {
    const app = await sdk.get("app", 1);
    const projects = await Promise.all(app.children.filter((c) => c.kind === "project").map((p) => sdk.get(p.addr, 0)));
    const before = await openHost();
    const prompt = syncPrompt(projects);
    const session = latestSession(before)?.addr;
    if (session) await act(session, "say", { text: prompt });
    else await act(host, "start-session", { prompt, title: "Read pull requests from GitHub", harness: "claude", model: "haiku", effort: "low" });
    let after;
    do {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      after = await sdk.get(host);
    } while (busyStatuses.includes(latestSession(after)?.status));
    if (readQueue(after)?.syncedAt === readQueue(before)?.syncedAt) throw new Error("GitHub couldn't be read. Its session shows why.");
  }

  function projectOf(pr, origins) {
    const line = origins.split("\n").find((l) => l.match(/github\.com[:/](.+?)(?:\.git)?\/?$/i)?.[1].toLowerCase() === pr.repo.toLowerCase());
    return line?.split(" ")[0] ?? "";
  }

  async function tasksUnder(addr) {
    const tasks = (await sdk.get(addr)).children.filter((c) => c.kind === "task");
    const nodes = await Promise.all(tasks.map(async (t) => [await sdk.get(t.addr, 0), ...(await tasksUnder(t.addr))]));
    return nodes.flat();
  }

  function taskOf(pr, tasks, byLink) {
    const open = (matches) => (matches.findLast((t) => t.fields.status !== "archived") ?? matches.at(-1))?.addr;
    return open(tasks.filter((t) => t.fields.branch === pr.head)) ?? (byLink && open(tasks.filter((t) => t.fields.link?.url === pr.url))) ?? "";
  }

  async function locate({ mine, reviews, origins }) {
    const placed = (prs) => prs.map((pr) => ({ ...pr, project: projectOf(pr, origins) }));
    const lists = { mine: placed(mine), reviews: placed(reviews) };
    const projects = [...new Set([...lists.mine, ...lists.reviews].map((pr) => pr.project).filter(Boolean))];
    const tasks = Object.fromEntries(await Promise.all(projects.map(async (p) => [p, await tasksUnder(p)])));
    const withTask = (prs, byLink) => prs.map((pr) => ({ ...pr, task: taskOf(pr, tasks[pr.project] ?? [], byLink) }));
    return { mine: withTask(lists.mine, false), reviews: withTask(lists.reviews, true) };
  }

  async function createTask(pr, shortcut) {
    const task = await act(pr.project, "create-task", shortcut.task(pr));
    await act(task, "set-link", { url: pr.url, label: `#${pr.number}` });
    await act(`artifact:${task.slice("task:".length)}/01-ticket.md`, "write", { content: ticket(pr) });
    return task;
  }

  async function reuseTask(task) {
    const { actions } = await sdk.get(task, 0);
    if (actions.some((a) => a.name === "reopen")) await act(task, "reopen");
    return task;
  }

  async function start({ url }, shortcut) {
    const pr = (await locate(readQueue(await sdk.get(host))))[shortcut.list].find((p) => p.url === url);
    if (!pr) throw new Error("This pull request is no longer in the list");
    const task = pr.task ? await reuseTask(pr.task) : await createTask(pr, shortcut);
    await act(task, "start-session", { skill: shortcut.skill, prompt: shortcut.prompt(pr) });
    sdk.focus(task);
    sdk.notify(`${shortcut.label} started on #${pr.number}`, "success");
  }

  function Shortcut({ pr, shortcut, busy, onStart }) {
    const reason = blocked(pr, shortcut);
    return h("span", { title: reason ?? undefined },
      h(ui.Button, { variant: "outline", size: "xs", disabled: busy || !!reason, onClick: () => onStart(shortcut) }, shortcut.label));
  }

  function IconButton({ icon, label, onClick }) {
    return h(ui.Button, { variant: "ghost", size: "icon-sm", title: label, "aria-label": label, onClick }, h(icon));
  }

  function Row({ pr, shortcuts, byline, onStarted }) {
    const [busy, setBusy] = React.useState(false);
    const onStart = (shortcut) => {
      setBusy(true);
      start(pr, shortcut).then(onStarted).catch((e) => sdk.notify(e.message, "error")).finally(() => setBusy(false));
    };
    return h(
      "div",
      { className: "flex flex-col gap-1 rounded-md border bg-card p-2" },
      h("div", { className: "flex items-center gap-2" },
        h("span", { className: "shrink-0 font-mono text-[11px] text-muted-foreground" }, `#${pr.number}`),
        h("span", { className: "line-clamp-2 min-w-0 flex-1 break-words", title: pr.title }, pr.title),
        pr.task && h(IconButton, { icon: icons.ArrowRight, label: "Go to its task", onClick: () => sdk.focus(pr.task) }),
        h(IconButton, { icon: icons.ExternalLink, label: "Open on GitHub", onClick: () => sdk.openUrl(pr.url) }),
      ),
      h("div", { className: "flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground" },
        h("span", { className: "min-w-0 truncate", title: byline }, byline),
        pr.draft && h(ui.Badge, null, "Draft"),
        pr.checksState && h("span", { className: checkTone[pr.checksState] }, `checks ${pr.checksState}`),
        pr.unresolvedThreads > 0 && h("span", null, threads(pr.unresolvedThreads)),
        h("span", { className: "ml-auto flex flex-wrap justify-end gap-1" },
          shortcuts.map((shortcut) => h(Shortcut, { key: shortcut.label, pr, shortcut, busy, onStart }))),
      ),
    );
  }

  function Section({ title, empty, children }) {
    return h(
      "section",
      { className: "flex flex-col gap-2" },
      h("h3", { className: "text-[11px] text-muted-foreground" }, `${title} · ${children.length}`),
      children.length ? children : h("p", { className: "text-muted-foreground" }, empty),
    );
  }

  function ReviewQueue() {
    const node = sdk.useNode(host);
    const link = node?.fields.link?.url;
    const queue = React.useMemo(() => readQueue(node), [link]);
    const [lists, setLists] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [asking, setAsking] = React.useState(false);
    const session = latestSession(node);
    const syncing = asking || busyStatuses.includes(session?.status);

    const place = () => queue && locate(queue).then(setLists, (e) => setError(e.message));
    React.useEffect(() => void place(), [queue]);

    const refresh = () => {
      setAsking(true);
      setError(null);
      sync().catch((e) => setError(e.message)).finally(() => setAsking(false));
    };
    const openSession = session && h(ui.Button, { variant: "outline", size: "xs", onClick: () => sdk.focus(session.addr, host) }, "Open session");

    return h(
      ui.ScrollArea,
      { className: "h-full" },
      h("div", { className: "flex flex-col gap-4 p-3" },
        h("div", { className: "flex items-center gap-2 text-muted-foreground" },
          h("span", { className: "min-w-0 flex-1 truncate" }, queue ? `Read ${new Date(queue.syncedAt).toLocaleString()}` : "Not read from GitHub yet"),
          h(ui.Button, { variant: "outline", size: "xs", disabled: syncing, onClick: refresh }, syncing ? "Reading…" : "Refresh")),
        session?.status === "waiting" && h("div", { className: "flex flex-wrap items-center gap-2 text-wait" }, "The refresh needs your approval.", openSession),
        error && h("div", { className: "flex flex-wrap items-center gap-2 text-bad" }, h("span", { className: "min-w-0 break-words" }, error), openSession),
        lists && h(Section, { title: "My open PRs", empty: "No open pull requests." },
          lists.mine.map((pr) => h(Row, { key: pr.url, pr, byline: pr.repo, shortcuts: fixesFor(pr), onStarted: place }))),
        lists && h(Section, { title: "Awaiting my review", empty: "Nothing to review." },
          lists.reviews.map((pr) => h(Row, { key: pr.url, pr, byline: `${pr.repo} · ${pr.author}`, shortcuts: [review], onStarted: place }))),
      ),
    );
  }

  sdk.registerPanel({ id: "review-queue", title: "Review queue", icon: "GitPullRequest", component: ReviewQueue, defaultPosition: "right" });
  sdk.registerCommand({ id: "review-queue.show", title: "Show the review queue", run: () => sdk.openPanel("review-queue") });
}
