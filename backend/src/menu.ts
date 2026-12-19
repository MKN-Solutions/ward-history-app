/**
 * Ward App menu in the Sheet, for the clerk: Setup and Get ward link.
 */
import { APP_URL } from './config';
import { inboxFolder, rootFolder } from './drive';
import { deploymentIdFromUrl, wardLink } from './pure';
import { ensureTabs } from './sheet';

export function onOpen(): void {
  SpreadsheetApp.getUi()
    .createMenu('Ward App')
    .addItem('Setup', 'wardAppSetup')
    .addItem('Get ward link', 'wardAppGetLink')
    .addSeparator()
    .addItem('How to update the deployment', 'wardAppUpdateHelp')
    .addToUi();
}

/** Creates tabs, defaults and folders. Safe to run again at any time. */
export function wardAppSetup(): void {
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

export function wardAppGetLink(): void {
  const ui = SpreadsheetApp.getUi();
  const url = ScriptApp.getService().getUrl() || '';
  const id = deploymentIdFromUrl(url);
  if (!id || /\/dev$/.test(url)) {
    ui.alert(
      'Not deployed yet',
      'Deploy first: Deploy -> New deployment -> Web app, Execute as: Me, Who has access: Anyone. ' +
        'Then run Ward App -> Get ward link again.',
      ui.ButtonSet.OK,
    );
    return;
  }
  const link = wardLink(APP_URL, id);
  const html = HtmlService.createHtmlOutput(
    `<div style="font:14px Arial,sans-serif">
       <p>Share this link with ward members. Opening it lets them <b>request</b> access;
       you approve each one in the <b>Users</b> tab.</p>
       <p><input id="l" style="width:100%;font-size:13px" readonly value="${escapeHtml(link)}"></p>
       <p><button onclick="var l=document.getElementById('l');l.select();document.execCommand('copy');this.textContent='Copied'">Copy link</button></p>
     </div>`,
  )
    .setWidth(520)
    .setHeight(220);
  ui.showModalDialog(html, 'Ward link');
}

export function wardAppUpdateHelp(): void {
  SpreadsheetApp.getUi().alert(
    'Updating the web app',
    'Deploy -> Manage deployments -> Edit (pencil) -> Version: New version -> Deploy.\n\n' +
      'Never click "New deployment" again: it makes a new link and every installed app stops working.',
    SpreadsheetApp.getUi().ButtonSet.OK,
  );
}
