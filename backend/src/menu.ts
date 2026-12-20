/**
 * Ward App menu in the Sheet, for the clerk: Setup, Get ward link and Set web app URL.
 */
import { APP_URL, TAB_SETTINGS } from './config';
import { inboxFolder, rootFolder } from './drive';
import { parseWebAppUrl, wardLink } from './pure';
import { ensureTabs, forgetSettings } from './sheet';

/** Any edit in the Settings tab takes effect at once (the script otherwise keeps Settings for 10 minutes). */
export function onEdit(e: GoogleAppsScript.Events.SheetsOnEdit): void {
  if (e && e.range && e.range.getSheet().getName() === TAB_SETTINGS) forgetSettings();
}

export function onOpen(): void {
  SpreadsheetApp.getUi()
    .createMenu('Ward App')
    .addItem('Setup', 'wardAppSetup')
    .addItem('Get ward link', 'wardAppGetLink')
    .addItem('Set web app URL', 'wardAppSetUrl')
    .addSeparator()
    .addItem('How to update the deployment', 'wardAppUpdateHelp')
    .addToUi();
}

/** Creates tabs, defaults and folders. Safe to run again at any time. */
export function wardAppSetup(): void {
  // Google's permission screen lets each permission be unticked; this asks again for any that are missing
  // (videos need "Connect to an external service"), and stops here until they are all given.
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  ensureTabs();
  const root = rootFolder();
  inboxFolder();
  SpreadsheetApp.getUi().alert(
    'Ward App setup is done',
    `Tabs: Users, Settings, Log.\nDrive folder: "${root.getName()}".\n\n` +
      'Next: fill in the Settings tab (ward name, stake, activity types), then ' +
      'Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone). ' +
      'Then use Ward App -> Get ward link.',
    SpreadsheetApp.getUi().ButtonSet.OK,
  );
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// The web app's deployment ID, saved once by the clerk. ScriptApp.getService().getUrl() can't be trusted for
// this: run from the Sheet it gives the script's own test deployment (a link that only works for the owner and
// answers everyone else with a 404), not the "Anyone" web app the clerk deployed.
const DEPLOYMENT_KEY = 'webAppDeployment';

interface SavedDeployment {
  scriptId: string;
  id: string;
}

/** The saved deployment ID, if it was saved in this very script (a copy of the template must not inherit it). */
function savedDeploymentId(): string | null {
  const raw = PropertiesService.getScriptProperties().getProperty(DEPLOYMENT_KEY);
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as SavedDeployment;
    return d.scriptId === ScriptApp.getScriptId() && d.id ? d.id : null;
  } catch (e) {
    return null;
  }
}

/** Asks for the Web app URL until it's valid or the clerk cancels. Returns the deployment ID or null. */
function askForDeployment(): string | null {
  const ui = SpreadsheetApp.getUi();
  let note = '';
  for (;;) {
    const r = ui.prompt(
      'Set web app URL',
      note +
        'In Extensions -> Apps Script, open Deploy -> Manage deployments and copy the Web app URL ' +
        '(it ends in /exec). Paste it here.\n\nNot deployed yet? Deploy -> New deployment -> Web app, ' +
        'Execute as: Me, Who has access: Anyone.',
      ui.ButtonSet.OK_CANCEL,
    );
    if (r.getSelectedButton() !== ui.Button.OK) return null;
    const id = parseWebAppUrl(r.getResponseText());
    if (id) {
      const saved: SavedDeployment = { scriptId: ScriptApp.getScriptId(), id };
      PropertiesService.getScriptProperties().setProperty(DEPLOYMENT_KEY, JSON.stringify(saved));
      return id;
    }
    note = 'That is not a Web app URL ending in /exec. ';
  }
}

function showLink(id: string): void {
  const link = wardLink(APP_URL, id);
  const html = HtmlService.createHtmlOutput(
    `<div style="font:14px Arial,sans-serif">
       <p>Share this link with ward members. Opening it lets them <b>request</b> access;
       you approve each one in the <b>Users</b> tab.</p>
       <p><input id="l" style="width:100%;font-size:13px" readonly value="${escapeHtml(link)}"></p>
       <p><button onclick="var l=document.getElementById('l');l.select();document.execCommand('copy');this.textContent='Copied'">Copy link</button></p>
       <p style="color:#666;font-size:12px">Wrong link? Use Ward App -> Set web app URL.</p>
     </div>`,
  )
    .setWidth(520)
    .setHeight(240);
  SpreadsheetApp.getUi().showModalDialog(html, 'Ward link');
}

export function wardAppGetLink(): void {
  const id = savedDeploymentId() || askForDeployment();
  if (id) showLink(id);
}

export function wardAppSetUrl(): void {
  const id = askForDeployment();
  if (id) showLink(id);
}

export function wardAppUpdateHelp(): void {
  SpreadsheetApp.getUi().alert(
    'Updating the web app',
    'Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.\n\n' +
      'Never click "New deployment" again: it makes a new link and every installed app stops working.',
    SpreadsheetApp.getUi().ButtonSet.OK,
  );
}
