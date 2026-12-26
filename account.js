// Name shown after login: the linked player, otherwise the part of the e-mail before the @.
function wdAccountMember(user) {
  if (!user) return null;
  var handle = currentUserProfile && currentUserProfile.uid === user.uid ? currentUserProfile.memberId : '';
  return getFullClanMembersList().find(function(member) { return wdOwnsRecord(member, user, 'email'); }) || (handle && findMemberByHandle(handle)) || null;
}
function wdAccountName(user) {
  var member = wdAccountMember(user), handle = currentUserProfile && currentUserProfile.uid === user.uid && currentUserProfile.memberId;
  return member ? wdCardName(member) : handle ? wdCardName({ name: handle }) : String(user.email || 'guest').split('@')[0];
}
function wdWelcome(user) {
  user = user || currentUser;
  return user ? 'Welcome ' + wdAccountName(user) : 'Welcome';
}
// Login window: own player card, role and account state.
function wdDrawAccount(user, role) {
  var member = wdAccountMember(user), box = document.getElementById('account-card');
  document.getElementById('user-role-badge').textContent = role;
  document.getElementById('user-display-email').textContent = user.email || '';
  document.getElementById('user-verified-status').textContent = user.emailVerified ? 'Confirmed' : 'Not confirmed yet';
  document.getElementById('resend-verification-box').style.display = user.emailVerified ? 'none' : 'block';
  document.getElementById('guest-clearance-note').style.display = role === 'Guest' ? 'block' : 'none';
  document.getElementById('authLabel').textContent = wdWelcome(user);
  if (document.getElementById('view-profile').style.display === 'block') document.getElementById('authModalTitle').textContent = wdWelcome(user);
  box.replaceChildren(member ? wdCard(member, { line: '', still: true }) : wdGuestCard(user));
  var open = document.getElementById('account-open');
  open.hidden = !member;
  open.onclick = function() { closeAuthModal(); openDossier(member.id); };
}
function wdGuestCard(user) {
  var card = wdNode('div', 'pcard clan-card'), face = wdNode('div', 'pcard-face'), art = wdNode('span', 'pcard-art'), img = document.createElement('img'), text = wdNode('span', 'pcard-text');
  img.className = 'clan-dragon'; img.src = 'images/dragon-head.webp'; img.alt = '';
  art.appendChild(img); text.append(wdNode('strong', '', wdAccountName(user)), wdNode('small', '', currentUserProfile && currentUserProfile.memberId ? 'White Dragon' : 'Not linked to a player yet'));
  face.append(art, text); card.appendChild(face);
  return card;
}
document.addEventListener('keydown', function(event) {
  if (event.key !== 'Escape') return;
  if (document.getElementById('privacyModal').classList.contains('active')) closePrivacyModal();
  else if (document.getElementById('authModal').classList.contains('active') && document.getElementById('wd-health-modal').hidden) closeAuthModal();
}, true);
// Firebase error codes in plain words.
function wdAuthText(message) {
  var texts = {
    'invalid-credential': 'E-mail address or password is wrong.', 'invalid-login-credentials': 'E-mail address or password is wrong.',
    'wrong-password': 'E-mail address or password is wrong.', 'user-not-found': 'E-mail address or password is wrong.',
    'invalid-email': 'This e-mail address is not valid.', 'missing-email': 'Enter your e-mail address.',
    'email-already-in-use': 'There is already an account with this e-mail address. Log in or set a new password.',
    'weak-password': 'The password needs at least 6 characters.', 'too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'network-request-failed': 'No connection. Check your internet and try again.', 'user-disabled': 'This account is blocked. Contact an admin.'
  };
  var code = /auth\/([a-z-]+)/.exec(String(message));
  return (code && texts[code[1]]) || (/INVALID_LOGIN_CREDENTIALS/.test(message) ? texts['wrong-password'] : message);
}
