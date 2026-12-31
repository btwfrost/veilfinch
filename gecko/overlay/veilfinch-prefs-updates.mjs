// Settings > About Veilfinch > "Veilfinch Updates" section.
//
// Shows the Veilfinch version, the update status, Check for Updates, Restart to
// Update (when a download is ready) and the What's new list. All real work is
// done by the launcher helpers through window.VeilfinchUpdateLib.
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const IDLE_TEXT = "Veilfinch checks for updates automatically in the background.";

class VeilfinchUpdatesCard extends MozLitElement {
  static properties = {
    version: { type: String },
    notes: { type: Array },
    statusText: { type: String },
    statusState: { type: String },
    pendingVersion: { type: String },
    busy: { type: Boolean },
  };

  constructor() {
    super();
    // Preferences runs in its own browser context, not the browser chrome window.
    this.lib = window.VeilfinchUpdateLib ||
      Services.wm.getMostRecentWindow("navigator:browser")?.VeilfinchUpdateLib || null;
    this.version = this.lib ? this.lib.APP_VERSION : "0.4.2";
    this.notes = this.lib ? this.lib.WHATS_NEW : [];
    this.statusText = IDLE_TEXT;
    this.statusState = "idle";
    this.pendingVersion = null;
    this.busy = false;
    this._timer = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this.refreshPending();
    this._timer = setInterval(() => this.refreshPending(), 10000);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  async refreshPending() {
    if (!this.lib || this.busy) return;
    let pending = null;
    try {
      pending = await this.lib.readPendingVersion();
    } catch (e) {
      pending = null;
    }
    this.pendingVersion = pending;
    if (pending) {
      this.statusState = "pending";
      this.statusText =
        "Veilfinch " + pending + " is ready to install. Restart to update.";
    } else if (this.statusState === "pending" || this.statusState === "idle") {
      this.statusState = "idle";
      this.statusText = IDLE_TEXT;
    }
  }

  async checkNow() {
    if (!this.lib || this.busy) return;
    this.busy = true;
    this.pendingVersion = null;
    this.statusState = "checking";
    this.statusText = "Checking for updates\u2026";
    const info = await this.lib.checkForUpdates((progress) => {
      if (progress === "checking") {
        this.statusState = "checking";
        this.statusText = "Checking for updates\u2026";
      } else if (progress === "downloading") {
        this.statusState = "checking";
        this.statusText = "Downloading the update\u2026";
      }
    });
    this.busy = false;
    if (info.state === "pending") {
      this.pendingVersion = info.version;
      this.statusState = "pending";
      this.statusText =
        "Veilfinch " + info.version + " is ready to install. Restart to update.";
    } else if (info.state === "uptodate") {
      this.statusState = "uptodate";
      this.statusText = info.text;
    } else {
      this.statusState = "error";
      this.statusText = info.text;
    }
  }

  async restartNow() {
    if (!this.lib) return;
    this.statusState = "pending";
    this.statusText = "Restarting to update\u2026";
    const result = await this.lib.restartToUpdate();
    if (!result.started) {
      this.statusState = "error";
      this.statusText = result.text;
    }
  }

  render() {
    return html`
      <link rel="stylesheet" href="chrome://browser/content/veilfinch-updates.css" />
      <div class="vf-upd-card">
        <p class="vf-upd-line">
          <strong>Veilfinch ${this.version}</strong>
          <span class="vf-upd-sub"> \u00b7 Firefox 162 engine</span>
        </p>
        <p class="vf-upd-line" id="veilfinch-updates-status" data-state=${this.statusState} role="status">
          ${this.statusText}
        </p>
        <div class="vf-upd-actions">
          ${this.pendingVersion
            ? html`<button
                type="button"
                class="vf-upd-btn primary"
                id="veilfinch-updates-restart"
                @click=${() => this.restartNow()}
              >
                Restart to Update to ${this.pendingVersion}
              </button>`
            : ""}
          <button
            type="button"
            class="vf-upd-btn"
            id="veilfinch-updates-check"
            ?disabled=${this.busy}
            @click=${() => this.checkNow()}
          >
            ${this.busy ? "Checking\u2026" : "Check for Updates"}
          </button>
        </div>
        <div class="vf-upd-notes">
          <h3 class="vf-upd-h2">What's new in ${this.version}</h3>
          <ul class="vf-upd-list">
            ${this.notes.map((item) => html`<li>${item}</li>`)}
          </ul>
        </div>
      </div>
    `;
  }
}

customElements.define("veilfinch-updates-card", VeilfinchUpdatesCard);

Preferences.addSetting({ id: "veilfinchUpdatesCard" });

SettingGroupManager.registerGroups({
  veilfinchUpdates: {
    l10nId: "veilfinch-updates-heading",
    iconSrc: "chrome://browser/skin/update-badge.svg",
    headingLevel: 2,
    items: [
      {
        id: "veilfinchUpdatesCard",
        control: "veilfinch-updates-card",
      },
    ],
  },
});
