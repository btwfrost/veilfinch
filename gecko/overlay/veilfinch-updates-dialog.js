// Veilfinch "Check for Updates" dialog window (chrome-privileged).
/* global VeilfinchUpdateLib, document, window */
(function () {
  "use strict";

  const U = window.VeilfinchUpdateLib;
  if (!U) return;

  let busy = false;

  function $(id) {
    return document.getElementById(id);
  }

  function setStatus(text, state) {
    const status = $("vf-upd-status");
    if (!status) return;
    status.textContent = text;
    status.setAttribute("data-state", state || "");
  }

  function showRestart(version) {
    const btn = $("vf-upd-restart");
    if (!btn) return;
    btn.hidden = !version;
    btn.textContent = version ? "Restart to Update to " + version : "Restart to Update";
  }

  async function setBusy(value) {
    busy = value;
    const recheck = $("vf-upd-recheck");
    if (recheck) {
      recheck.disabled = value;
      recheck.textContent = value ? "Checking…" : "Check Again";
    }
  }

  async function runCheck(auto) {
    if (busy) return;
    await setBusy(true);
    showRestart(null);
    setStatus("Checking for updates…", "checking");
    const info = await U.checkForUpdates((progress) => {
      if (progress === "checking") setStatus("Checking for updates…", "checking");
      else if (progress === "downloading") {
        setStatus("Downloading the update…", "downloading");
      }
    });
    await setBusy(false);
    if (info.state === "pending") {
      setStatus("Veilfinch " + info.version + " is ready to install. Restart to update.", "pending");
      showRestart(info.version);
    } else if (info.state === "uptodate") {
      setStatus(info.text, "uptodate");
    } else {
      setStatus(info.text, "error");
    }
  }

  async function init() {
    $("vf-upd-version").textContent =
      "Veilfinch " + U.APP_VERSION + " \u00b7 Firefox 162 engine";
    const notesTitle = $("vf-upd-notes-title");
    if (notesTitle) notesTitle.textContent = U.WHATS_NEW_TITLE;
    const list = $("vf-upd-notes");
    if (list) {
      for (const item of U.WHATS_NEW) {
        const li = document.createElementNS("http://www.w3.org/1999/xhtml", "li");
        li.textContent = item;
        list.appendChild(li);
      }
    }
    $("vf-upd-close").addEventListener("click", () => window.close());
    $("vf-upd-recheck").addEventListener("click", () => runCheck(false));
    $("vf-upd-restart").addEventListener("click", async () => {
      setStatus("Restarting to update…", "pending");
      showRestart(null);
      $("vf-upd-recheck").disabled = true;
      const result = await U.restartToUpdate();
      if (!result.started) {
        setStatus(result.text, "error");
        $("vf-upd-recheck").disabled = false;
        showRestart(await U.readPendingVersion());
      }
    });
    const pending = await U.readPendingVersion();
    if (pending) {
      setStatus("Veilfinch " + pending + " is ready to install. Restart to update.", "pending");
      showRestart(pending);
    } else {
      await runCheck(true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
