export async function sendTg(token, chatId, text) {
  if (!token || !chatId || !text) return;
  try {
    await fetch(`https://api.telegram.org/bot${token.trim()}/sendMessage`, {
      method: "POST",
      mode: "no-cors",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ chat_id: String(chatId).trim(), text })
    });
  } catch {}
}

export function notifyTgOthers(state, text) {
  if (!state.tgToken) return;
  const myUid = state.user?.uid;
  Object.values(state.usersMap || {}).forEach(u => {
    if (u.uid !== myUid && u.tgChatId) sendTg(state.tgToken, u.tgChatId, text);
  });
}
