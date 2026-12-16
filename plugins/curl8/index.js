/** curl8: a small HTTP client; send a request with headers, a body and a bearer token, or paste a curl command, and read the response. */
export default function setup(sdk) {
  const { React, ui } = sdk;
  const h = React.createElement;
  const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];
  const maxShown = 200_000;
  const unreachable =
    "The server can't be reached, or it doesn't allow calls from layer8 (CORS). Public http:// addresses are also blocked. The server may still have run the request.";
  const curlOptions = {
    request: ["-X", "--request"],
    header: ["-H", "--header"],
    data: ["-d", "--data", "--data-raw", "--data-ascii", "--data-binary"],
    urlencode: ["--data-urlencode"],
    json: ["--json"],
    user: ["-u", "--user"],
    bearer: ["--oauth2-bearer"],
    agent: ["-A", "--user-agent"],
    referer: ["-e", "--referer"],
    cookie: ["-b", "--cookie"],
    url: ["--url"],
    ignored: ["-o", "--output", "-w", "--write-out", "-m", "--max-time", "--connect-timeout", "--retry", "-c", "--cookie-jar"],
  };
  const curlFlags = {
    head: ["-I", "--head"],
    get: ["-G", "--get"],
    ignored: ["-s", "--silent", "-S", "--show-error", "-L", "--location", "-i", "--include", "-v", "--verbose", "-f", "--fail", "-k", "--insecure",
      "-N", "--no-buffer", "-g", "--globoff", "-O", "--remote-name", "-#", "--progress-bar", "--compressed", "--http1.1", "--http2", "--fail-with-body"],
  };
  const byFlag = (table) => new Map(Object.entries(table).flatMap(([kind, flags]) => flags.map((flag) => [flag, kind])));
  const takesValue = byFlag(curlOptions);
  const standsAlone = byFlag(curlFlags);
  let draft = { method: "GET", url: "", token: "", headers: "", body: "" };

  const hasBody = (method) => method !== "GET" && method !== "HEAD";

  function parseJson(text) {
    try {
      return { value: JSON.parse(text) };
    } catch {
      return null;
    }
  }

  function pretty(text) {
    const json = parseJson(text);
    return json ? JSON.stringify(json.value, null, 2) : text;
  }

  function parseUrl(text) {
    const url = URL.canParse(text) ? new URL(text) : null;
    if (!/^https?:$/.test(url?.protocol)) throw new Error("Enter a full URL, starting with http:// or https://");
    return url.href;
  }

  function parseHeaders(text) {
    return text.split("\n").map((line) => line.trim()).filter(Boolean).map((line) => {
      const colon = line.indexOf(":");
      if (colon < 1) throw new Error(`Write each header as "Name: value". This line isn't: ${line}`);
      return [line.slice(0, colon).trim(), line.slice(colon + 1).trim()];
    });
  }

  function build({ method, url, token, headers: headerText, body: bodyText }, signal) {
    const href = parseUrl(url.trim());
    const typed = parseHeaders(headerText);
    const headers = new Headers(typed);
    const body = hasBody(method) && bodyText ? bodyText : undefined;
    if (token.trim()) headers.set("Authorization", `Bearer ${token.trim()}`);
    if (body && !headers.has("Content-Type") && parseJson(body)) headers.set("Content-Type", "application/json");
    const request = new Request(href, { method, headers, body, signal, cache: "no-store" });
    return { request, dropped: typed.map(([name]) => name).filter((name) => !request.headers.has(name)) };
  }

  function unescapeAnsi(text) {
    const named = { n: "\n", r: "\r", t: "\t" };
    return text.replace(/\\(?:u([0-9a-fA-F]{1,4})|x([0-9a-fA-F]{1,2})|([^]))/g, (_, u, x, c) =>
      c ? named[c] ?? c : String.fromCharCode(parseInt(u ?? x, 16)));
  }

  /** Splits a shell command into words, resolving quotes, up to the first pipe or redirection. */
  function shellWords(command) {
    const part = /\$'((?:\\[^]|[^'\\])*)'|'([^']*)'|"((?:\\[^]|[^"\\])*)"|\\([^\r\n])|([^\s'"\\]+)/y;
    const gap = /(?:\s|\\\r?\n)*/y;
    const words = [];
    let at = 0;
    const take = (pattern) => {
      pattern.lastIndex = at;
      const match = pattern.exec(command);
      if (match) at = pattern.lastIndex;
      return match;
    };
    for (take(gap); at < command.length && !/^\d?[|;&<>]/.test(command.slice(at, at + 2)); take(gap)) {
      let word = "";
      const start = at;
      for (let match = take(part); match; match = take(part)) {
        const [, ansi, single, double, escaped, plain] = match;
        word += ansi !== undefined ? unescapeAnsi(ansi) : double !== undefined ? double.replace(/\\(?:\r?\n|([$`"\\]))/g, "$1") : single ?? escaped ?? plain;
      }
      if (at === start) throw new Error("This curl command has an unclosed quote.");
      words.push(word);
    }
    return words;
  }

  /** Reads curl's arguments as [kind, value] pairs, splitting grouped short flags such as -sXPOST. */
  function curlArgs([, ...words]) {
    const args = [];
    while (words.length) {
      const word = words.shift();
      const long = word.startsWith("--");
      if (!long && !/^-./.test(word)) {
        args.push(["url", word]);
        continue;
      }
      const flag = long ? word : word.slice(0, 2);
      const rest = long ? "" : word.slice(2);
      if (takesValue.has(flag)) {
        if (!rest && !words.length) throw new Error(`${flag} needs a value.`);
        args.push([takesValue.get(flag), rest || words.shift()]);
      } else if (standsAlone.has(flag)) {
        args.push([standsAlone.get(flag), true]);
        if (rest) words.unshift(`-${rest}`);
      } else throw new Error(`curl8 can't import the curl option ${flag}.`);
    }
    return args;
  }

  function urlencode(value) {
    const [, name, content] = value.match(/^([^=]*=)?([^]*)$/);
    return (name === "=" ? "" : name ?? "") + encodeURIComponent(content);
  }

  function fromCurl(command) {
    const args = curlArgs(shellWords(command));
    const all = (kind) => args.filter(([k]) => k === kind).map(([, value]) => value);
    const last = (kind) => all(kind).at(-1);
    const urls = all("url");
    if (urls.length !== 1) throw new Error(`Paste a curl command with one URL. This one has ${urls.length}.`);
    if ([...all("data"), ...all("json"), ...all("header")].some((v) => v.startsWith("@")) || all("urlencode").some((v) => /^[^=]*@/.test(v)))
      throw new Error("curl8 can't read files, so it can't import @file.");

    const form = args.filter(([k]) => k === "data" || k === "urlencode").map(([k, v]) => (k === "data" ? v : urlencode(v))).join("&");
    const json = all("json").join("");
    const data = form || json;
    const sendsData = args.some(([k]) => k === "data" || k === "urlencode" || k === "json");
    const method = (last("request") ?? (last("head") ? "HEAD" : sendsData && !last("get") ? "POST" : "GET")).toUpperCase();
    if (!methods.includes(method)) throw new Error(`curl8 can't send ${method} requests.`);
    if (data && !last("get") && !hasBody(method)) throw new Error(`The browser can't send a body with ${method}.`);

    const headers = all("header").map((line) => line.replace(/^([^:]+);\s*$/, "$1:"));
    const typed = (name) => headers.some((line) => line.toLowerCase().startsWith(`${name.toLowerCase()}:`));
    const preset = (name, value) => value !== undefined && !typed(name) && headers.push(`${name}: ${value}`);
    const user = last("user");
    preset("Authorization", last("bearer") && `Bearer ${last("bearer")}`);
    preset("Authorization", user && `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(user.includes(":") ? user : `${user}:`)))}`);
    preset("User-Agent", last("agent"));
    preset("Referer", last("referer"));
    preset("Cookie", last("cookie"));
    if (json) preset("Accept", "application/json");
    if (data && !last("get")) preset("Content-Type", json ? "application/json" : "application/x-www-form-urlencoded");

    const bearer = /^authorization:\s*bearer\s+/i;
    const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(urls[0]) ? urls[0] : `http://${urls[0]}`;
    return {
      method,
      url: last("get") && data ? `${url}${url.includes("?") ? "&" : "?"}${data}` : url,
      token: headers.find((line) => bearer.test(line))?.replace(bearer, "").trim() ?? "",
      headers: headers.filter((line) => !bearer.test(line)).join("\n"),
      body: last("get") ? "" : data,
    };
  }

  async function send(request) {
    const start = performance.now();
    const res = await fetch(request);
    const bytes = await res.arrayBuffer();
    return {
      status: res.status,
      statusText: res.statusText,
      ms: Math.round(performance.now() - start),
      size: bytes.byteLength,
      headers: [...res.headers],
      text: new TextDecoder().decode(bytes),
    };
  }

  function Field({ label, children }) {
    return h("label", { className: "grid gap-1" }, h("span", { className: "text-[12px] text-muted-foreground" }, label), children);
  }

  function Response({ response }) {
    const [raw, setRaw] = React.useState(false);
    const { status, statusText, ms, size, headers, text } = response;
    const body = React.useMemo(() => (raw ? text : pretty(text)), [raw, text]);
    return h(
      "section",
      { className: "grid gap-2", "aria-label": "Response" },
      h("p", null,
        h("span", { className: `font-medium ${status < 400 ? "text-ok" : "text-bad"}` }, `${status} ${statusText}`.trim()),
        h("span", { className: "text-muted-foreground" }, ` · ${ms} ms · ${size.toLocaleString()} B`)),
      h("h3", { className: "text-[11px] text-muted-foreground" }, "Headers · Only the headers the browser exposes"),
      h("dl", { className: "font-mono text-[11px]" }, headers.map(([name, value]) =>
        h("div", { key: name, className: "break-all" },
          h("dt", { className: "inline text-muted-foreground" }, `${name}: `), h("dd", { className: "inline" }, value)))),
      h("div", { className: "flex items-center justify-between" },
        h("h3", { className: "text-[11px] text-muted-foreground" }, "Body"),
        h(ui.Button, { variant: raw ? "secondary" : "ghost", size: "xs", "aria-pressed": raw, onClick: () => setRaw(!raw) }, "Raw")),
      body.length > maxShown && h("p", { className: "text-wait" }, `Showing the first ${maxShown.toLocaleString()} characters.`),
      body
        ? h("pre", { className: "whitespace-pre-wrap break-all rounded-md border bg-card p-2 font-mono text-[11px]" }, body.slice(0, maxShown))
        : h("p", { className: "text-muted-foreground" }, "Empty body."),
    );
  }

  function Curl8() {
    const [form, setForm] = React.useState(draft);
    const [result, setResult] = React.useState({});
    const [pending, setPending] = React.useState(null);
    React.useEffect(() => () => pending?.abort(), [pending]);

    const edit = (changes) => {
      draft = { ...draft, ...changes };
      setForm(draft);
    };
    const field = (key) => ({ value: form[key], onChange: (e) => edit({ [key]: e.target.value }) });

    const importCurl = (e) => {
      const command = e.clipboardData.getData("text").trim();
      if (!/^curl\s/.test(command)) return;
      e.preventDefault();
      try {
        edit(fromCurl(command));
        setResult({});
      } catch (err) {
        setResult({ error: err.message });
      }
    };

    const submit = async (e) => {
      e.preventDefault();
      if (pending) return;
      const controller = new AbortController();
      let built;
      try {
        built = build(form, controller.signal);
      } catch (err) {
        return setResult({ error: err.message });
      }
      const { request, dropped } = built;
      setPending(controller);
      setResult({ dropped });
      try {
        setResult({ dropped, response: await send(request) });
      } catch (err) {
        setResult(controller.signal.aborted ? { cancelled: true } : { dropped, error: err.message, hint: unreachable });
      }
      setPending(null);
    };

    const { dropped, response, error, hint, cancelled } = result;
    return h(
      "div",
      { className: "flex h-full flex-col gap-3 overflow-auto p-3" },
      h("form", { className: "grid gap-2", onSubmit: submit },
        h("div", { className: "flex gap-2" },
          h("div", { className: "w-28 shrink-0" },
            h(ui.NativeSelect, { "aria-label": "Method", ...field("method") }, methods.map((m) => h("option", { key: m, value: m }, m)))),
          h(ui.Input, { className: "min-w-0 flex-1", "aria-label": "URL", placeholder: "URL, or paste a curl command", spellCheck: false, onPaste: importCurl, ...field("url") })),
        h(Field, { label: "Bearer token" },
          h(ui.Input, { type: "password", autoComplete: "off", "aria-label": "Bearer token", placeholder: "Kept in memory only", ...field("token") })),
        h(Field, { label: "Headers" },
          h(ui.Textarea, { className: "font-mono text-[12px]", rows: 2, "aria-label": "Headers", placeholder: "X-Api-Key: 42", spellCheck: false, ...field("headers") })),
        hasBody(form.method) && h(Field, { label: "Body" },
          h(ui.Textarea, { className: "font-mono text-[12px]", rows: 4, "aria-label": "Body", placeholder: '{"name": "Ada"}', spellCheck: false, ...field("body") })),
        pending
          ? h(ui.Button, { key: "cancel", type: "button", size: "sm", variant: "outline", onClick: () => pending.abort() }, "Cancel")
          : h(ui.Button, { key: "send", type: "submit", size: "sm" }, "Send")),
      dropped?.length > 0 && h("p", { className: "text-wait" }, `Not sent, the browser doesn't allow it: ${dropped.join(", ")}`),
      error && h("p", { className: "text-bad", role: "alert" }, error),
      hint && h("p", { className: "text-muted-foreground" }, hint),
      cancelled && h("p", { className: "text-muted-foreground" }, "Cancelled. The server may still have run the request."),
      response && h(Response, { response }),
    );
  }

  sdk.registerPanel({ id: "curl8", title: "curl8", icon: "Send", component: Curl8 });
  sdk.registerCommand({ id: "curl8.show", title: "Show curl8", run: () => sdk.openPanel("curl8") });
}
