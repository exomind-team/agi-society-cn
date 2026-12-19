// External script: the account page is served with `script-src 'self'`,
// so inline scripts are blocked by CSP and must not be used here.
(function () {
  'use strict';
  const form = document.getElementById('account-form');
  const status = document.getElementById('status');
  const submit = document.getElementById('submit');
  if (!form || !status || !submit) return;

  function show(text, error) {
    status.textContent = text;
    status.classList.toggle('error', Boolean(error));
    status.hidden = !text;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const current = document.getElementById('current-password').value;
    const next = document.getElementById('new-password').value;
    const confirm = document.getElementById('confirm-password').value;
    if (next !== confirm) { show('两次输入的新密码不一致。', true); return; }
    submit.disabled = true;
    show('正在更新…');
    try {
      // Absolute origin: a user:pass@ page URL would otherwise break fetch().
      const endpoint = new URL('api/password', location.origin + location.pathname).href;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Basic ' + btoa(unescape(encodeURIComponent('admin:' + current)))
        },
        body: JSON.stringify({ newPassword: next, confirmPassword: confirm })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error?.message || '更新失败。');
      document.getElementById('current-password').value = '';
      document.getElementById('new-password').value = '';
      document.getElementById('confirm-password').value = '';
      show('密码已更新。返回工作台后请用新密码继续；如果浏览器仍缓存旧密码，请重新加载。');
    } catch (error) {
      show(error.message || '更新失败，请重试。', true);
    } finally {
      submit.disabled = false;
    }
  });

  // Never let a password reach the URL bar or browser history.
  form.setAttribute('method', 'post');
  form.setAttribute('action', 'javascript:void 0');
})();
