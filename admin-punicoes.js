(function () {
  if (!window.firebase || !firebase.apps || !firebase.apps.length) return;
  const auth = firebase.auth();
  const db = firebase.firestore();
  const $ = (id) => document.getElementById(id);
  const ID_RE = /^[A-Z0-9]{8}$/;
  const DAY = 86400000;
  const FLAGS = [
    ["ban", "Banir (não entra nem cria salas e é expulso de onde estiver)"],
    ["mute", "Silenciar (chat e GIFs)"],
    ["noShare", "Sem compartilhar tela"],
    ["noCam", "Sem câmera"],
    ["noYt", "Sem YouTube"]
  ];
  const SHORT = { ban: "Banido", mute: "Silenciado", noShare: "Sem tela", noCam: "Sem câmera", noYt: "Sem YouTube" };
  const DURS = [[1, "1 dia"], [7, "7 dias"], [30, "30 dias"], [0, "Permanente"]];

  let puns = new Map();
  let info = new Map();
  let unsubs = [];
  let built = false;
  let showAll = false;
  let cur = null;
  let dlg = null;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function live(p) {
    return !!p && (!p.until || p.until > Date.now());
  }

  function fmt(ms) {
    return new Date(ms).toLocaleString("pt-BR");
  }

  function bumpMeta() {
    return db.collection("punish").doc("_meta").set({ v: Date.now() });
  }

  function addStyle() {
    const s = document.createElement("style");
    s.textContent = [
      ".tabs { display: flex; gap: 8px; margin-bottom: 16px; }",
      ".pcard .flags { display: flex; flex-wrap: wrap; gap: 6px; }",
      ".pcard .flag { font-size: 0.75rem; font-weight: 700; padding: 2px 9px; border-radius: 999px; border: 1px solid var(--danger); color: var(--danger); }",
      ".pcard.expired { opacity: 0.6; }",
      "dialog#punDlg { width: min(520px, 94vw); max-height: 92vh; overflow: auto; background: var(--card); color: var(--text); border: 1px solid var(--border); border-radius: 14px; padding: 18px; }",
      "dialog#punDlg::backdrop { background: rgba(0, 0, 0, 0.55); }",
      "dialog#punDlg h2 { margin: 0 0 12px; font-size: 1.15rem; }",
      "dialog#punDlg label.f { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; color: var(--muted); font-size: 0.85rem; }",
      "dialog#punDlg label.f input, dialog#punDlg label.f select, dialog#punDlg label.f textarea { width: 100%; }",
      "dialog#punDlg label.c { display: flex; gap: 8px; align-items: flex-start; margin-bottom: 6px; }",
      "dialog#punDlg .presets { display: flex; gap: 8px; margin: 8px 0 12px; }",
      "dialog#punDlg .row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }"
    ].join("\n");
    document.head.appendChild(s);
  }

  function field(labelText, control) {
    const l = el("label", "f");
    l.appendChild(el("span", "", labelText));
    l.appendChild(control);
    return l;
  }

  function buildDialog() {
    dlg = document.createElement("dialog");
    dlg.id = "punDlg";
    dlg.appendChild(el("h2", "", "Punir"));
    const id = el("input");
    id.id = "pdId";
    id.maxLength = 8;
    id.autocomplete = "off";
    id.style.textTransform = "uppercase";
    dlg.appendChild(field("Identificador (8 letras e números, o “ID” da denúncia)", id));
    const nick = el("input");
    nick.id = "pdNick";
    nick.maxLength = 40;
    nick.autocomplete = "off";
    dlg.appendChild(field("Apelido (só para você lembrar)", nick));
    FLAGS.forEach(([k, label]) => {
      const l = el("label", "c");
      const cb = el("input");
      cb.type = "checkbox";
      cb.id = "pd_" + k;
      l.append(cb, el("span", "", label));
      dlg.appendChild(l);
    });
    const presets = el("div", "presets");
    const all = el("button", "", "Tirar tudo (menos banir)");
    all.type = "button";
    all.addEventListener("click", () => {
      FLAGS.forEach(([k]) => {
        $("pd_" + k).checked = k !== "ban";
      });
    });
    const none = el("button", "", "Limpar");
    none.type = "button";
    none.addEventListener("click", () => {
      FLAGS.forEach(([k]) => {
        $("pd_" + k).checked = false;
      });
    });
    presets.append(all, none);
    dlg.appendChild(presets);
    const dur = el("select");
    dur.id = "pdDur";
    DURS.forEach(([d, label]) => {
      const o = el("option", "", label);
      o.value = String(d);
      dur.appendChild(o);
    });
    dur.value = "7";
    dlg.appendChild(field("Duração (conta a partir de agora)", dur));
    const warn = el("textarea");
    warn.id = "pdWarn";
    warn.rows = 2;
    warn.maxLength = 200;
    dlg.appendChild(field("Aviso na tela do punido (opcional, até 200 caracteres)", warn));
    const note = el("textarea");
    note.id = "pdNote";
    note.rows = 2;
    note.maxLength = 500;
    dlg.appendChild(field("Notas (só você vê)", note));
    const rl = el("label", "c");
    rl.id = "pdResolveWrap";
    const rc = el("input");
    rc.type = "checkbox";
    rc.id = "pdResolve";
    rc.checked = true;
    rl.append(rc, el("span", "", "Marcar a denúncia como resolvida"));
    dlg.appendChild(rl);
    const err = el("div", "err");
    err.id = "pdErr";
    err.hidden = true;
    dlg.appendChild(err);
    const row = el("div", "row");
    const cancel = el("button", "", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", () => dlg.close());
    const save = el("button", "primary", "Aplicar");
    save.type = "button";
    save.id = "pdSave";
    save.addEventListener("click", saveDialog);
    row.append(cancel, save);
    dlg.appendChild(row);
    document.body.appendChild(dlg);
  }

  function showErr(text) {
    const e = $("pdErr");
    e.hidden = !text;
    e.textContent = text || "";
  }

  function openDialog(opts) {
    cur = opts;
    const old = opts.id ? puns.get("v_" + opts.id) : null;
    const oldInfo = opts.id ? info.get("v_" + opts.id) : null;
    $("pdId").value = opts.id || "";
    $("pdId").readOnly = !!opts.id;
    $("pdNick").value = opts.nick || (oldInfo && oldInfo.nick) || "";
    FLAGS.forEach(([k]) => {
      $("pd_" + k).checked = old ? old[k] === true : k === "mute";
    });
    $("pdDur").value = "7";
    $("pdWarn").value = (old && old.warn) || "";
    $("pdNote").value = (oldInfo && oldInfo.note) || "";
    $("pdResolveWrap").hidden = !opts.report;
    $("pdResolve").checked = true;
    showErr("");
    $("pdSave").disabled = false;
    dlg.showModal();
  }

  async function saveDialog() {
    const id = $("pdId").value.trim().toUpperCase();
    if (!ID_RE.test(id)) return showErr("Identificador inválido: são 8 letras e números.");
    const flags = {};
    FLAGS.forEach(([k]) => {
      flags[k] = $("pd_" + k).checked;
    });
    const warn = $("pdWarn").value.trim().slice(0, 200);
    if (!FLAGS.some(([k]) => flags[k]) && !warn) return showErr("Escolha ao menos uma punição ou escreva um aviso.");
    const days = Number($("pdDur").value);
    const now = Date.now();
    const data = Object.assign({}, flags, {
      until: days ? now + days * DAY : 0,
      at: now,
      warn
    });
    const priv = {
      note: $("pdNote").value.trim().slice(0, 500),
      nick: $("pdNick").value.trim().slice(0, 40)
    };
    $("pdSave").disabled = true;
    showErr("");
    try {
      await db.collection("punish").doc("v_" + id).set(data);
      await db.collection("punishAdmin").doc("v_" + id).set(priv);
      await bumpMeta();
      if (cur && cur.report && $("pdResolve").checked) {
        await db.collection("reports").doc(cur.report).update({ status: "resolved" });
      }
      dlg.close();
    } catch (e) {
      showErr("Não foi possível salvar: " + (e.code || e.message));
    }
    $("pdSave").disabled = false;
  }

  async function removePun(docId) {
    if (!confirm("Remover esta punição? Ela deixa de valer em até 1 minuto nas salas abertas.")) return;
    try {
      await db.collection("punish").doc(docId).delete();
      await db.collection("punishAdmin").doc(docId).delete();
      await bumpMeta();
    } catch (e) {
      alert("Não foi possível remover: " + (e.code || e.message));
    }
  }

  function renderPuns() {
    const grid = $("punGrid");
    grid.innerHTML = "";
    const rows = [...puns.entries()].filter(([, p]) => showAll || live(p)).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    const active = [...puns.values()].filter(live).length;
    $("tabPun").textContent = "Punições (" + active + " ativas)";
    $("punMsg").hidden = rows.length > 0;
    $("punMsg").textContent = showAll ? "Nenhuma punição registrada." : "Nenhuma punição ativa.";
    rows.forEach(([docId, p]) => {
      const id = docId.slice(2);
      const x = info.get(docId) || {};
      const c = el("div", "card pcard" + (live(p) ? "" : " expired"));
      const top = el("div", "top");
      top.appendChild(el("span", "who", x.nick || "(sem apelido)"));
      top.appendChild(el("span", "badge " + (live(p) ? "analyzing" : "dismissed"), live(p) ? "Ativa" : "Expirada"));
      c.appendChild(top);
      c.appendChild(el("div", "meta", "ID " + id + " · aplicada em " + fmt(p.at || 0) + " · " + (p.until ? "até " + fmt(p.until) : "permanente")));
      const flags = el("div", "flags");
      FLAGS.forEach(([k]) => {
        if (p[k]) flags.appendChild(el("span", "flag", SHORT[k]));
      });
      if (flags.children.length) c.appendChild(flags);
      if (p.warn) c.appendChild(el("div", "text", "Aviso: " + p.warn));
      if (x.note) c.appendChild(el("div", "meta", "Notas: " + x.note));
      const actions = el("div", "actions");
      const edit = el("button", "", "Editar");
      edit.type = "button";
      edit.addEventListener("click", () => openDialog({ id, nick: x.nick }));
      const del = el("button", "danger", "Remover");
      del.type = "button";
      del.addEventListener("click", () => removePun(docId));
      actions.append(edit, del);
      c.appendChild(actions);
      grid.appendChild(c);
    });
    if (typeof window.render === "function") window.render();
  }

  function setTab(name) {
    $("repTab").hidden = name !== "reports";
    $("punTab").hidden = name !== "puns";
    $("tabRep").setAttribute("aria-pressed", String(name === "reports"));
    $("tabPun").setAttribute("aria-pressed", String(name === "puns"));
  }

  function build() {
    if (built) return;
    built = true;
    addStyle();
    buildDialog();
    const panel = $("panel");
    const nav = el("div", "tabs");
    const bRep = el("button", "", "Denúncias");
    bRep.type = "button";
    bRep.id = "tabRep";
    bRep.addEventListener("click", () => setTab("reports"));
    const bPun = el("button", "", "Punições");
    bPun.type = "button";
    bPun.id = "tabPun";
    bPun.addEventListener("click", () => setTab("puns"));
    nav.append(bRep, bPun);
    panel.querySelector(".sub").after(nav);
    const repTab = el("div");
    repTab.id = "repTab";
    nav.after(repTab);
    repTab.append($("q").parentElement, $("chips"), $("msg"), $("grid"));
    const punTab = el("div");
    punTab.id = "punTab";
    punTab.hidden = true;
    const bar = el("div", "bar");
    const add = el("button", "primary", "Punir por ID");
    add.type = "button";
    add.addEventListener("click", () => openDialog({}));
    const all = el("button", "", "Mostrar expiradas");
    all.type = "button";
    all.setAttribute("aria-pressed", "false");
    all.addEventListener("click", () => {
      showAll = !showAll;
      all.setAttribute("aria-pressed", String(showAll));
      renderPuns();
    });
    bar.append(add, all);
    const msg = el("div", "msg", "Carregando...");
    msg.id = "punMsg";
    const grid = el("div", "grid");
    grid.id = "punGrid";
    punTab.append(bar, msg, grid);
    repTab.after(punTab);
    setTab("reports");
  }

  window.__punBtn = function (r) {
    const id = String(r.targetId || "");
    const p = puns.get("v_" + id);
    const b = el("button", "danger", live(p) ? "Punido · editar" : "Punir");
    b.type = "button";
    b.disabled = !ID_RE.test(id);
    b.title = b.disabled ? "Esta denúncia não tem identificador (o apelido foi digitado à mão)." : "";
    b.addEventListener("click", () => openDialog({ id, nick: r.target, report: r.id }));
    return b;
  };

  auth.onAuthStateChanged((user) => {
    unsubs.forEach((u) => u());
    unsubs = [];
    puns = new Map();
    info = new Map();
    const admin = !!user && user.email === ADMIN_EMAIL && user.emailVerified;
    if (!admin) return;
    build();
    const fail = (e) => {
      $("punMsg").hidden = false;
      $("punMsg").textContent = "Erro ao ler as punições: " + (e.code || e.message);
    };
    unsubs.push(db.collection("punish").onSnapshot(
      (snap) => {
        puns = new Map();
        snap.docs.forEach((d) => {
          if (d.id !== "_meta") puns.set(d.id, d.data());
        });
        renderPuns();
      },
      fail
    ));
    unsubs.push(db.collection("punishAdmin").onSnapshot(
      (snap) => {
        info = new Map();
        snap.docs.forEach((d) => info.set(d.id, d.data()));
        renderPuns();
      },
      fail
    ));
  });
})();
