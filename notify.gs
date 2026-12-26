// ARISE email alerts. Runs in YOUR Google account and only ever emails YOU.
// Runs for free inside Google Apps Script. Setup steps are in the app: Settings, People, Turn on email alerts.
const APP = 'https://ttkairamkonda.github.io/arise-tracker/';
const API_KEY = 'AIzaSyDzvQ0wLtKtRpuo52wAskXql6l2euhyOSY'; // the same public web key the app uses
const DAILY_LIMIT = 30;

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    // Ask Google who really sent this, so strangers cannot trigger emails with made up names.
    const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: String(body.token || '') }), muteHttpExceptions: true
    });
    const user = (JSON.parse(res.getContentText()).users || [])[0];
    if (res.getResponseCode() !== 200 || !user) return ContentService.createTextOutput('no');

    const owner = Session.getEffectiveUser().getEmail();
    if (body.test) { if (user.email === owner) MailApp.sendEmail(owner, 'ARISE: email alerts work', 'You will get an email like this when someone asks to join.'); return ContentService.createTextOutput('ok'); }

    const lock = LockService.getScriptLock(); lock.waitLock(10000);
    const props = PropertiesService.getScriptProperties(), day = 'n' + new Date().toDateString(), sent = Number(props.getProperty(day) || 0);
    if (Date.now() - Number(props.getProperty(user.localId) || 0) < 3600000 || sent >= DAILY_LIMIT) return ContentService.createTextOutput('ok'); // at most one email an hour per person
    const clean = (v, n) => String(v || '').replace(/[\r\n]+/g, ' ').slice(0, n);
    MailApp.sendEmail(owner, 'ARISE: ' + clean(body.name, 60) + ' wants to join',
      clean(body.name, 60) + '\n' + user.email + '\n\n"' + clean(body.note, 300) + '"\n\nApprove or decline: ' + APP + '#people');
    props.setProperty(user.localId, String(Date.now())); props.setProperty(day, String(sent + 1));
  } catch (err) { console.error(err); }
  return ContentService.createTextOutput('ok');
}

function testEmail() {
  UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true }); // asks for both permissions now
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'ARISE: email alerts work', 'You will get an email like this when someone asks to join.');
}
